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
import Soup from "gi://Soup";
import St from "gi://St";

import {
	Extension,
	gettext as _,
} from "resource:///org/gnome/shell/extensions/extension.js";
import * as PanelMenu from "resource:///org/gnome/shell/ui/panelMenu.js";
import * as PopupMenu from "resource:///org/gnome/shell/ui/popupMenu.js";

import * as Main from "resource:///org/gnome/shell/ui/main.js";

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

const Indicator = GObject.registerClass(
	class Indicator extends PanelMenu.Button {
		_init(settings, dir) {
			super._init(0.0, _("Mensa Menu"));

			this._settings = settings;
			this._dir = dir;
			this._session = new Soup.Session();
			this._menuItems = [];
			this._loadingItem = null;
			this._dateOffset = 0; // Start with today (0 day offset)
			this._settingsConnection = null;

			// Create horizontal layout for icon and arrows
			this._layout = new St.BoxLayout({
				vertical: false,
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

			// Setup menu
			this._setupMenu();

			// Connect to settings changes
			this._settingsConnection = this._settings.connect("changed", () => {
				this._updateDisplay();
				this._fetchMensaMenu();
			});

			// Initial fetch
			this._updateDisplay();
			this._fetchMensaMenu();
		}

		_setupMenu() {
			// Date navigation section
			const dateSection = new PopupMenu.PopupMenuSection();

			// Date navigation row
			const dateBox = new St.BoxLayout({
				vertical: false,
				x_align: Clutter.ActorAlign.CENTER,
			});

			this._prevDateButton = new St.Button({
				child: new St.Icon({
					icon_name: "go-previous-symbolic",
					style_class: "popup-menu-icon",
				}),
				style_class: "button",
			});

			this._dateLabel = new St.Label({
				text: this._getDateString(),
				style_class: "popup-menu-item",
				x_align: Clutter.ActorAlign.CENTER,
				x_expand: true,
			});

			this._nextDateButton = new St.Button({
				child: new St.Icon({
					icon_name: "go-next-symbolic",
					style_class: "popup-menu-icon",
				}),
				style_class: "button",
			});

			this._prevDateButton.connect("clicked", () => {
				this._dateOffset = Math.max(0, this._dateOffset - 1);
				this._updateDisplay();
				this._fetchMensaMenu();
			});

			this._nextDateButton.connect("clicked", () => {
				this._dateOffset = this._dateOffset + 1;
				this._updateDisplay();
				this._fetchMensaMenu();
			});

			dateBox.add_child(this._prevDateButton);
			dateBox.add_child(this._dateLabel);
			dateBox.add_child(this._nextDateButton);

			const dateItem = new PopupMenu.PopupBaseMenuItem({
				reactive: false,
			});
			dateItem.add_child(dateBox);
			dateSection.addMenuItem(dateItem);

			this.menu.addMenuItem(dateSection);

			// Mensa navigation section
			this._mensaSection = new PopupMenu.PopupMenuSection();
			this.menu.addMenuItem(this._mensaSection);
			this._setupMensaNavigation(); // Refresh button
			this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

			this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
		}

		_setupMensaNavigation() {
			// Clear existing mensa navigation
			this._mensaSection.removeAll();

			const selectedMensas = this._settings.get_strv("selected-mensas");

			if (selectedMensas.length >= 1) {
				const mensaBox = new St.BoxLayout({
					vertical: false,
					x_align: Clutter.ActorAlign.CENTER,
				});

				// Only add navigation arrows if there are multiple mensas
				if (selectedMensas.length > 1) {
					this._prevMensaButton = new St.Button({
						child: new St.Icon({
							icon_name: "go-previous-symbolic",
							style_class: "popup-menu-icon",
						}),
						style_class: "button",
					});

					this._prevMensaButton.connect("clicked", () => {
						const currentIndex = this._settings.get_int("current-mensa-index");
						const selectedMensas = this._settings.get_strv("selected-mensas");
						const newIndex =
							(currentIndex - 1 + selectedMensas.length) %
							selectedMensas.length;
						this._settings.set_int("current-mensa-index", newIndex);
					});

					mensaBox.add_child(this._prevMensaButton);
				}

				// Always show the mensa label
				this._mensaLabel = new St.Label({
					text: this._getCurrentMensaName(),
					style_class: "popup-menu-item",
					x_align: Clutter.ActorAlign.CENTER,
					x_expand: true,
				});

				mensaBox.add_child(this._mensaLabel);

				// Only add navigation arrows if there are multiple mensas
				if (selectedMensas.length > 1) {
					this._nextMensaButton = new St.Button({
						child: new St.Icon({
							icon_name: "go-next-symbolic",
							style_class: "popup-menu-icon",
						}),
						style_class: "button",
					});

					this._nextMensaButton.connect("clicked", () => {
						const currentIndex = this._settings.get_int("current-mensa-index");
						const selectedMensas = this._settings.get_strv("selected-mensas");
						const newIndex = (currentIndex + 1) % selectedMensas.length;
						this._settings.set_int("current-mensa-index", newIndex);
					});

					mensaBox.add_child(this._nextMensaButton);
				}

				const mensaItem = new PopupMenu.PopupBaseMenuItem({
					reactive: false,
				});
				mensaItem.add_child(mensaBox);
				this._mensaSection.addMenuItem(mensaItem);
			}
		}

		_updateDisplay() {
			// Update date label
			if (this._dateLabel) {
				this._dateLabel.text = this._getDateString();
			}

			// Update mensa navigation
			this._setupMensaNavigation();

			// Update mensa label if it exists
			if (this._mensaLabel) {
				this._mensaLabel.text = this._getCurrentMensaName();
			}
		}

		_getDateString() {
			const date = new Date();
			// Apply the date offset
			date.setDate(date.getDate() + this._dateOffset);

			const options = {
				weekday: "short",
				year: "numeric",
				month: "short",
				day: "numeric",
			};
			return date.toLocaleDateString("de-DE", options);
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
			// Clear existing menu items
			this._clearMenuItems();

			// Show loading indicator
			this._showLoading();

			const date = new Date();
			date.setDate(date.getDate() + this._dateOffset);
			const dateString = date.toISOString().split("T")[0];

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
				null,
				(session, result) => {
					try {
						const bytes = session.send_and_read_finish(result);
						const decoder = new TextDecoder("utf-8");
						const response = decoder.decode(bytes.get_data());

						console.log(`Response length: ${response.length}`);
						console.log(`Fetching menu for mensa ${mensaId} on ${dateString}`);

						this._parseMenuResponse(response);
					} catch (error) {
						console.error("Error fetching menu:", error);
						this._showError(_("Failed to fetch menu"));

						// fallback: try again
						//setTimeout(() => {
						//	this._fetchMensaMenu();
						//}, 5000); // Retry after 5 seconds
					}
				},
			);
		}

		_parseMenuResponse(html) {
			this._hideLoading();

			// Simple approach: find all food titles and prices separately, then match them
			const titlePattern =
				/<p[^>]*class="[^"]*food_title[^"]*"[^>]*>\s*(.*?)\s*<\/p>/gi;
			const pricePattern =
				/<p[^>]*class="[^"]*font-weight-bold text-dark prices[^"]*"[^>]*>\s*([^\/]+)/gi;

			const titles = [...html.matchAll(titlePattern)];
			const prices = [...html.matchAll(pricePattern)];

			console.log(`Found ${titles.length} titles and ${prices.length} prices`);

			if (titles.length === 0) {
				this._showError(_("Kein Angebot an diesem Tag gefunden"));
				return;
			}

			for (let i = 0; i < titles.length; i++) {
				const title = this._cleanHtmlText(titles[i][1]).trim();
				// remove allergies - remove patterns like [15], [A1], etc.
				const cleanTitle = title.replace(/\s*\[[^\]]+\]\s*/g, "").trim();

				const price =
					i < prices.length
						? `${this._cleanHtmlText(prices[i][1]).trim()} €`
						: "";

				const menuText = price ? `${price} - ${cleanTitle}` : cleanTitle;
				console.log(`Adding menu item: ${menuText}`);
				this._addMenuItem(menuText);
			}

			// Fallback: if no dishes found, try the simple parsing method
			if (this._menuItems.length === 0) {
				console.log("No items found, trying fallback parsing");
				this._parseSimpleMenu(html);
			}
		}

		_parseSimpleMenu(html) {
			// Fallback parsing method - look for food_title classes directly
			const titlePattern =
				/<p[^>]*class="[^"]*food_title[^"]*"[^>]*>\s*(.*?)\s*<\/p>/gi;
			const matches = [...html.matchAll(titlePattern)];

			if (matches.length === 0) {
				this._showError(_("Could not parse menu data"));
				return;
			}

			for (const match of matches) {
				const cleanText = this._cleanHtmlText(match[1]).trim();
				// remove allergies - remove patterns like [15], [A1], etc.
				const finalText = cleanText.replace(/\s*\[[^\]]+\]\s*/g, "").trim();
				if (finalText && finalText.length > 5) {
					console.log(`Adding fallback menu item: ${finalText}`);
					this._addMenuItem(finalText);
				}
			}
		}

		_cleanHtmlText(text) {
			// Remove HTML tags and decode entities
			return text
				.replace(/<[^>]*>/g, "")
				.replace(/&nbsp;/g, " ")
				.replace(/&amp;/g, "&")
				.replace(/&lt;/g, "<")
				.replace(/&gt;/g, ">")
				.replace(/&quot;/g, '"')
				.replace(/&#39;/g, "'")
				.trim();
		}

		_addMenuItem(text) {
			if (!text || text.length === 0) return;

			const item = new PopupMenu.PopupMenuItem(text);
			item.label.clutter_text.set_line_wrap(true);
			item.label.clutter_text.set_max_length(100);
			item.actor.add_style_class_name("mensa-menu-item");
			item.connect("activate", () => {
				this._openMensaWebsite();
			});
			this.menu.addMenuItem(item);
			this._menuItems.push(item);
		}

		_addInfoLink() {}

		_openMensaWebsite() {
			// Get tomorrow's date and current mensa
			const date = new Date();
			date.setDate(date.getDate() + this._dateOffset);
			const dateString = date.toISOString().split("T")[0];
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

		_showLoading() {
			this._loadingItem = new PopupMenu.PopupMenuItem(_("Lade Speiseplan..."));
			this._loadingItem.setSensitive(false);
			this._loadingItem.actor.add_style_class_name("mensa-loading");
			this.menu.addMenuItem(this._loadingItem);
		}

		_hideLoading() {
			if (this._loadingItem) {
				this._loadingItem.destroy();
				this._loadingItem = null;
			}
		}

		_showError(message) {
			this._hideLoading();
			const errorItem = new PopupMenu.PopupMenuItem(message);
			errorItem.setSensitive(false);
			errorItem.actor.add_style_class_name("mensa-error");
			this.menu.addMenuItem(errorItem);
		}

		_clearMenuItems() {
			// Clear our tracked menu items
			for (const item of this._menuItems) {
				item.destroy();
			}
			this._menuItems = [];

			// Clear loading item if it exists
			if (this._loadingItem) {
				this._loadingItem.destroy();
				this._loadingItem = null;
			}

			// Only remove menu items that are actual food items or error messages
			// Keep navigation controls and separators
			const menuItems = this.menu._getMenuItems();
			const itemsToRemove = [];

			for (const item of menuItems) {
				// Remove items that have our specific style classes
				if (
					item.actor &&
					(item.actor.has_style_class_name("mensa-menu-item") ||
						item.actor.has_style_class_name("mensa-error") ||
						item.actor.has_style_class_name("mensa-loading") ||
						item.actor.has_style_class_name("mensa-separator") ||
						item.actor.has_style_class_name("mensa-info-link"))
				) {
					itemsToRemove.push(item);
				}
			}

			for (const item of itemsToRemove) {
				item.destroy();
			}
		}

		destroy() {
			if (this._session) {
				this._session = null;
			}
			if (this._settings && this._settingsConnection) {
				this._settings.disconnect(this._settingsConnection);
				this._settingsConnection = null;
			}
			this._settings = null;
			super.destroy();
		}
	},
);

export default class MensaExtension extends Extension {
	enable() {
		this._settings = this.getSettings();
		this._indicator = new Indicator(this._settings, this.dir);
		Main.panel.addToStatusArea(this.uuid, this._indicator);
	}

	disable() {
		this._indicator?.destroy();
		this._indicator = null;
		this._settings = null;
	}
}
