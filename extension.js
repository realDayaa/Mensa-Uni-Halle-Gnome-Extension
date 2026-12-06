/* extension.js
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 * SPDX-License-Identifier: GPL-2.0-or-later
 */

import Clutter from "gi://Clutter";
import GLib from "gi://GLib";
import GObject from "gi://GObject";
import Gio from "gi://Gio";
import Pango from "gi://Pango";
import Soup from "gi://Soup";
import St from "gi://St";

import {
	Extension,
	gettext as _,
} from "resource:///org/gnome/shell/extensions/extension.js";
import * as PanelMenu from "resource:///org/gnome/shell/ui/panelMenu.js";
import * as PopupMenu from "resource:///org/gnome/shell/ui/popupMenu.js";

import * as Main from "resource:///org/gnome/shell/ui/main.js";
import * as Config from "resource:///org/gnome/shell/misc/config.js";

import { parseMenu } from "./parser.js";

// St.BoxLayout replaced `vertical` with `orientation` in GNOME 48 and dropped
// `vertical` in GNOME 51; 46 and 47 only know `vertical`.
const SHELL_MAJOR = parseInt(Config.PACKAGE_VERSION.split(".")[0], 10);
function boxOrientation(vertical) {
	if (SHELL_MAJOR >= 48)
		return {
			orientation: vertical
				? Clutter.Orientation.VERTICAL
				: Clutter.Orientation.HORIZONTAL,
		};
	return { vertical };
}

const MENSAS = [
	{ id: "3", name: "Harzmensa" },
	{ id: "5", name: "Weinbergmensa" },
	{ id: "7", name: "Mensa Köthen" },
	{ id: "8", name: "Mensa Bernburg" },
	{ id: "9", name: "Mensa Neuwerk" },
	{ id: "10", name: "Mensa Tulpe" },
	{ id: "12", name: "Mensa Burg" },
	{ id: "13", name: "Mensa Dessau" },
	{ id: "14", name: "Mensa Franckesche Stiftungen" },
	{ id: "16", name: "Mensa Merseburg" },
	{ id: "17", name: "Heidemensa" },
	{ id: "22", name: "Mensa Lohmannstraße" },
];

// Gap between the popup menu and the floating dish photo
const PREVIEW_GAP = 8;

const Indicator = GObject.registerClass(
	class Indicator extends PanelMenu.Button {
		_init(settings, dir, uuid) {
			super._init(0.0, _("Mensa Menu"));

			this._settings = settings;
			this._dir = dir;
			this._session = new Soup.Session();
			this._cancellable = null;
			this._dishes = null; // null while loading or after an error
			this._dateOffset = 0; // Start with today (0 day offset)
			this._previewItem = null;

			// Dish photos are cached in the runtime dir: private to the user
			// and cleared on logout, so the cache never needs pruning.
			this._imageDir = GLib.build_filenamev([
				GLib.get_user_runtime_dir(),
				uuid,
				"images",
			]);

			// Create horizontal layout for icon and arrows
			this._layout = new St.BoxLayout({
				...boxOrientation(false),
				x_align: Clutter.ActorAlign.CENTER,
				y_align: Clutter.ActorAlign.CENTER,
			});

			// Create main icon (load custom SVG, fall back to themed icon)
			let gicon = null;
			try {
				const iconPath = GLib.build_filenamev([
					this._dir.get_path(),
					"icons",
					"mensa-symbolic.svg",
				]);
				gicon = Gio.icon_new_for_string(iconPath);
			} catch (e) {
				logError(e, "Failed to load custom mensa icon, falling back");
			}

			this._icon = new St.Icon({
				gicon: gicon || null,
				icon_name: gicon ? null : "restaurant-symbolic",
				style_class: "system-status-icon",
			});

			this._layout.add_child(this._icon);
			this.add_child(this._layout);

			// Floating photo shown next to the menu while a dish is hovered
			this._preview = new St.Widget({
				style_class: "mensa-preview",
				visible: false,
			});
			Main.uiGroup.add_child(this._preview);

			this.menu.connect("open-state-changed", (menu, isOpen) => {
				if (!isOpen) this._hidePreview();
			});

			// Setup menu
			this._setupMenu();

			// Connect to settings changes
			this._settingsConnections = [
				this._settings.connect("changed::selected-mensas", () =>
					this._refresh(),
				),
				this._settings.connect("changed::current-mensa-index", () =>
					this._refresh(),
				),
				// Only the shown price changes, no need to fetch again
				this._settings.connect("changed::price-category", () =>
					this._renderDishes(),
				),
			];

			// Initial fetch
			this._refresh();
		}

		_setupMenu() {
			// Header: mensa name and date, each with its own navigation arrows
			this._mensaLabel = new St.Label({
				style_class: "mensa-name",
				x_expand: true,
				y_align: Clutter.ActorAlign.CENTER,
			});
			this._prevMensaButton = this._createNavButton(
				"go-previous-symbolic",
				_("Vorherige Mensa"),
				() => this._switchMensa(-1),
			);
			this._nextMensaButton = this._createNavButton(
				"go-next-symbolic",
				_("Nächste Mensa"),
				() => this._switchMensa(1),
			);

			this._dateLabel = new St.Label({
				style_class: "mensa-date",
				x_expand: true,
				y_align: Clutter.ActorAlign.CENTER,
			});
			this._prevDateButton = this._createNavButton(
				"go-previous-symbolic",
				_("Vorheriger Tag"),
				() => {
					this._dateOffset = Math.max(0, this._dateOffset - 1);
					this._refresh();
				},
			);
			this._nextDateButton = this._createNavButton(
				"go-next-symbolic",
				_("Nächster Tag"),
				() => {
					this._dateOffset = this._dateOffset + 1;
					this._refresh();
				},
			);

			const header = new St.BoxLayout({
				...boxOrientation(true),
				x_expand: true,
				style_class: "mensa-header",
			});
			header.add_child(
				this._createNavRow(
					this._mensaLabel,
					this._prevMensaButton,
					this._nextMensaButton,
				),
			);
			header.add_child(
				this._createNavRow(
					this._dateLabel,
					this._prevDateButton,
					this._nextDateButton,
				),
			);

			// Not insensitive (reactive: false would dim the text), just inert
			const headerItem = new PopupMenu.PopupBaseMenuItem({
				activate: false,
				hover: false,
				can_focus: false,
			});
			headerItem.add_child(header);
			this.menu.addMenuItem(headerItem);

			this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

			// Dishes, loading indicator or error message
			this._dishSection = new PopupMenu.PopupMenuSection();
			this.menu.addMenuItem(this._dishSection);
		}

		_createNavButton(iconName, accessibleName, onClicked) {
			const button = new St.Button({
				child: new St.Icon({ icon_name: iconName }),
				style_class: "icon-button mensa-nav-button",
				accessible_name: accessibleName,
				y_align: Clutter.ActorAlign.CENTER,
			});
			button.connect("clicked", onClicked);
			return button;
		}

		_createNavRow(label, prevButton, nextButton) {
			const row = new St.BoxLayout({
				...boxOrientation(false),
				style_class: "mensa-nav-row",
			});
			row.add_child(label);
			row.add_child(prevButton);
			row.add_child(nextButton);
			return row;
		}

		_switchMensa(step) {
			const selectedMensas = this._settings.get_strv("selected-mensas");
			if (selectedMensas.length === 0) return;

			const currentIndex = Math.min(
				this._settings.get_int("current-mensa-index"),
				selectedMensas.length - 1,
			);
			const newIndex =
				(currentIndex + step + selectedMensas.length) % selectedMensas.length;
			this._settings.set_int("current-mensa-index", newIndex);
		}

		_refresh() {
			this._updateDisplay();
			this._fetchMensaMenu();
		}

		_updateDisplay() {
			this._dateLabel.text = this._getDateString();
			this._mensaLabel.text = this._getCurrentMensaName();

			// There is no going back before today
			this._prevDateButton.reactive = this._dateOffset > 0;

			// Only show mensa arrows if there are multiple mensas
			const hasMultipleMensas =
				this._settings.get_strv("selected-mensas").length > 1;
			this._prevMensaButton.visible = hasMultipleMensas;
			this._nextMensaButton.visible = hasMultipleMensas;
		}

		_getDate() {
			return GLib.DateTime.new_now_local().add_days(this._dateOffset);
		}

		_getIsoDateString() {
			// Local date, toISOString() would give the UTC date around midnight
			return this._getDate().format("%Y-%m-%d");
		}

		_getDateString() {
			const date = new Date();
			// Apply the date offset
			date.setDate(date.getDate() + this._dateOffset);

			const options = {
				weekday: "long",
				year: "numeric",
				month: "2-digit",
				day: "2-digit",
			};
			const dateString = date.toLocaleDateString("de-DE", options);

			const relativeDay = [_("Heute"), _("Morgen")][this._dateOffset];
			return relativeDay ? `${relativeDay} · ${dateString}` : dateString;
		}

		_getCurrentMensaName() {
			const selectedMensas = this._settings.get_strv("selected-mensas");
			const currentIndex = this._settings.get_int("current-mensa-index");

			if (selectedMensas.length === 0) return "No Mensa Selected";

			const mensaId =
				selectedMensas[Math.min(currentIndex, selectedMensas.length - 1)];
			const mensa = MENSAS.find((m) => m.id === mensaId);
			return mensa ? mensa.name : `Mensa ${mensaId}`;
		}

		_getCurrentMensaId() {
			const selectedMensas = this._settings.get_strv("selected-mensas");
			const currentIndex = this._settings.get_int("current-mensa-index");

			if (selectedMensas.length === 0) return "14"; // Default fallback

			return selectedMensas[Math.min(currentIndex, selectedMensas.length - 1)];
		}

		_fetchMensaMenu() {
			// Drop responses of earlier requests (e.g. when clicking through dates quickly)
			this._cancellable?.cancel();
			this._cancellable = new Gio.Cancellable();

			this._dishes = null;
			this._showStatus(_("Lade Speiseplan..."), "mensa-loading");

			const dateString = this._getIsoDateString();

			// Get current mensa ID
			const mensaId = this._getCurrentMensaId();

			const message = Soup.Message.new_from_encoded_form(
				"POST",
				"https://meine-mensa.de/speiseplan_iframe",
				Soup.form_encode_hash({
					date: dateString,
					week: "0",
					"location_ids[]": mensaId,
				}),
			);

			// Set headers
			message.request_headers.append(
				"User-Agent",
				"Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0",
			);
			message.request_headers.append(
				"Accept",
				"text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/png,image/svg+xml,*/*;q=0.8",
			);
			message.request_headers.append(
				"Accept-Language",
				"de,en-US;q=0.7,en;q=0.3",
			);
			message.request_headers.append(
				"Content-Type",
				"application/x-www-form-urlencoded",
			);
			message.request_headers.append("Origin", "https://meine-mensa.de");
			message.request_headers.append(
				"Referer",
				"https://meine-mensa.de/speiseplan_iframe",
			);

			this._session.send_and_read_async(
				message,
				GLib.PRIORITY_DEFAULT,
				this._cancellable,
				(session, result) => {
					try {
						const bytes = session.send_and_read_finish(result);
						if (message.get_status() !== Soup.Status.OK)
							throw new Error(`HTTP status ${message.get_status()}`);

						const decoder = new TextDecoder("utf-8");
						const response = decoder.decode(bytes.get_data());

						this._dishes = parseMenu(response);
						console.log(
							`Found ${this._dishes.length} dishes for mensa ${mensaId} on ${dateString}`,
						);
						this._renderDishes();
					} catch (error) {
						if (this._isCancelled(error)) return;

						console.error("Error fetching menu:", error);
						this._showStatus(_("Failed to fetch menu"), "mensa-error");
					}
				},
			);
		}

		_isCancelled(error) {
			return (
				error instanceof GLib.Error &&
				error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)
			);
		}

		_renderDishes() {
			// Still loading or the request failed: keep the status message
			if (this._dishes === null) return;

			this._hidePreview();
			this._dishSection.removeAll();

			if (this._dishes.length === 0) {
				this._showStatus(
					_("Kein Angebot an diesem Tag gefunden"),
					"mensa-error",
				);
				return;
			}

			// Index into the "Studis / Mitarbeitende / Gäste" prices
			const priceIndex = this._settings.get_enum("price-category");
			const getPrice = (dish) =>
				dish.prices[priceIndex] ?? dish.prices[0] ?? "";
			// "3,80 €" -> 3.8, dishes without a price end up last
			const getPriceValue = (dish) =>
				parseFloat(getPrice(dish).replace(",", ".")) || 0;

			// Most expensive first, equal prices keep the website's order
			const dishes = [...this._dishes].sort(
				(a, b) => getPriceValue(b) - getPriceValue(a),
			);

			for (const dish of dishes) {
				this._dishSection.addMenuItem(
					this._createDishItem(dish, getPrice(dish)),
				);
			}
		}

		_createDishItem(dish, price) {
			const item = new PopupMenu.PopupBaseMenuItem({
				style_class: "mensa-dish",
			});

			const box = new St.BoxLayout({
				...boxOrientation(true),
				x_expand: true,
				style_class: "mensa-dish-box",
			});

			// Title and the price of the selected category side by side
			const header = new St.BoxLayout({
				...boxOrientation(false),
				style_class: "mensa-dish-header",
			});

			const title = new St.Label({
				text: dish.title,
				style_class: "mensa-dish-title",
				x_expand: true,
			});
			this._enableLineWrap(title);
			header.add_child(title);

			const priceLabel = new St.Label({
				text: price,
				style_class: "mensa-dish-price",
				y_align: Clutter.ActorAlign.START,
			});
			header.add_child(priceLabel);

			box.add_child(header);

			if (dish.sides.length > 0) {
				const sides = new St.Label({ style_class: "mensa-dish-sides" });
				sides.clutter_text.set_markup(
					`<b>${_("Wahlbeilagen")}:</b> ${GLib.markup_escape_text(dish.sides.join(", "), -1)}`,
				);
				this._enableLineWrap(sides);
				box.add_child(sides);
			}

			if (dish.tags.length > 0) {
				const tags = new St.BoxLayout({
					...boxOrientation(false),
					style_class: "mensa-dish-tags",
				});
				for (const tag of dish.tags) {
					tags.add_child(
						new St.Label({ text: tag, style_class: "mensa-dish-tag" }),
					);
				}
				box.add_child(tags);
			}

			item.add_child(box);

			// "active" covers both mouse hover and keyboard focus
			item.connect("notify::active", () => {
				if (item.active) this._showPreview(item, dish);
				else if (this._previewItem === item) this._hidePreview();
			});

			item.connect("activate", () => {
				this._openMensaWebsite();
			});

			return item;
		}

		_enableLineWrap(label) {
			label.clutter_text.line_wrap = true;
			label.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
			label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
		}

		_showPreview(item, dish) {
			if (!dish.image) {
				this._hidePreview();
				return;
			}

			const file = this._getImageFile(dish.image);
			if (file.query_exists(null)) {
				this._previewItem = item;
				this._displayPreview(item, file);
				return;
			}

			// Don't keep showing the previous dish while this photo downloads
			this._hidePreview();
			this._previewItem = item;
			this._downloadImage(dish.image, file, () => {
				// The pointer may have moved on in the meantime
				if (this._previewItem === item && this.menu.isOpen)
					this._displayPreview(item, file);
			});
		}

		_displayPreview(item, file) {
			this._preview.style = `background-image: url("${file.get_uri()}");`;
			this._positionPreview(item);
			Main.uiGroup.set_child_above_sibling(this._preview, null);

			if (!this._preview.visible) {
				this._preview.opacity = 0;
				this._preview.show();
				this._preview.ease({
					opacity: 255,
					duration: 150,
					mode: Clutter.AnimationMode.EASE_OUT_QUAD,
				});
			}
		}

		_hidePreview() {
			this._previewItem = null;
			this._preview?.remove_all_transitions();
			this._preview?.hide();
		}

		_positionPreview(item) {
			const monitor =
				Main.layoutManager.findMonitorForActor(this.menu.actor) ??
				Main.layoutManager.primaryMonitor;
			const [menuX] = this.menu.box.get_transformed_position();
			const [menuWidth] = this.menu.box.get_transformed_size();
			const [, itemY] = item.get_transformed_position();
			const [, , width, height] = this._preview.get_preferred_size();

			// Prefer the left side of the menu, the indicator usually sits on the right
			let x = menuX - width - PREVIEW_GAP;
			if (x < monitor.x) x = menuX + menuWidth + PREVIEW_GAP;

			const y = Math.max(
				monitor.y,
				Math.min(itemY, monitor.y + monitor.height - height),
			);

			this._preview.set_position(Math.round(x), Math.round(y));
		}

		_getImageFile(url) {
			const name = GLib.compute_checksum_for_string(
				GLib.ChecksumType.SHA1,
				url,
				-1,
			);
			return Gio.File.new_for_path(
				GLib.build_filenamev([this._imageDir, `${name}.png`]),
			);
		}

		_downloadImage(url, file, callback) {
			const message = Soup.Message.new("GET", url);
			if (!message) return;

			const cancellable = this._cancellable;
			this._session.send_and_read_async(
				message,
				GLib.PRIORITY_DEFAULT,
				cancellable,
				(session, result) => {
					try {
						const bytes = session.send_and_read_finish(result);
						if (message.get_status() !== Soup.Status.OK)
							throw new Error(`HTTP status ${message.get_status()}`);

						GLib.mkdir_with_parents(this._imageDir, 0o700);
						file.replace_contents_bytes_async(
							bytes,
							null,
							false,
							Gio.FileCreateFlags.REPLACE_DESTINATION,
							cancellable,
							(source, res) => {
								try {
									source.replace_contents_finish(res);
									callback();
								} catch (error) {
									if (!this._isCancelled(error))
										console.error("Error saving dish image:", error);
								}
							},
						);
					} catch (error) {
						if (!this._isCancelled(error))
							console.error("Error fetching dish image:", error);
					}
				},
			);
		}

		_openMensaWebsite() {
			const dateString = this._getIsoDateString();
			const mensaId = this._getCurrentMensaId();

			// Construct URL - this opens the iframe URL directly which shows the menu
			const url = `https://meine-mensa.de/speiseplan_iframe?date=${dateString}&week=0&location_ids[]=${mensaId}`;

			console.log(`Opening URL: ${url}`);

			try {
				// Use Gio to open the URL in the default browser
				Gio.app_info_launch_default_for_uri(url, null);
			} catch (error) {
				console.error("Failed to open URL:", error);
				// Fallback: try using xdg-open
				try {
					GLib.spawn_command_line_async(`xdg-open "${url}"`);
				} catch (fallbackError) {
					console.error("Fallback URL opening also failed:", fallbackError);
				}
			}
		}

		_showStatus(message, styleClass) {
			this._hidePreview();
			this._dishSection.removeAll();

			const item = new PopupMenu.PopupMenuItem(message);
			item.setSensitive(false);
			item.add_style_class_name(styleClass);
			this._dishSection.addMenuItem(item);
		}

		destroy() {
			this._cancellable?.cancel();
			this._cancellable = null;
			if (this._session) {
				this._session.abort();
				this._session = null;
			}
			if (this._settings) {
				for (const id of this._settingsConnections)
					this._settings.disconnect(id);
				this._settingsConnections = [];
			}
			this._settings = null;
			this._preview?.destroy();
			this._preview = null;
			super.destroy();
		}
	},
);

export default class MensaExtension extends Extension {
	enable() {
		this._settings = this.getSettings();
		this._indicator = new Indicator(this._settings, this.dir, this.uuid);
		Main.panel.addToStatusArea(this.uuid, this._indicator);
	}

	disable() {
		this._indicator?.destroy();
		this._indicator = null;
		this._settings = null;
	}
}
