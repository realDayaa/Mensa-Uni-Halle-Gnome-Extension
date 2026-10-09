/* parser.js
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

// Parses the HTML of https://meine-mensa.de/speiseplan_iframe.
// Kept free of GNOME imports so it can be tested standalone (see test/test_parsing.js).

// Each dish is rendered as <div class="card food-container ...">
const CARD_SPLIT_PATTERN = /<div[^>]*class="[^"]*\bfood-container\b[^"]*"[^>]*>/i;
const TITLE_PATTERN = /<p[^>]*class="[^"]*\bfood_title\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i;
const PRICE_PATTERN = /<p[^>]*class="[^"]*\bprices\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i;
const SIDES_PATTERN = /Wahlbeilagen:\s*<\/div>\s*<div[^>]*>([\s\S]*?)<\/div>/i;
const IMG_PATTERN = /<img\b[^>]*>/gi;

// Allergen / additive markers like "[15]", "(G2)" or "(A1, C)"
const ALLERGEN_PATTERN =
	/\s*(\[[^\]]+\]|\((?:[A-Z]\d*|\d+)(?:\s*,\s*(?:[A-Z]\d*|\d+))*\))/g;

export function cleanHtmlText(text) {
	// Remove HTML tags and decode entities
	return text
		.replace(/<[^>]*>/g, "")
		.replace(/&nbsp;/g, " ")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/\s+/g, " ")
		.trim();
}

function stripAllergens(text) {
	return text.replace(ALLERGEN_PATTERN, "").trim();
}

function getAttribute(tag, name) {
	const match = tag.match(new RegExp(`\\b${name}="([^"]*)"`, "i"));
	return match ? cleanHtmlText(match[1]) : null;
}

function parseDish(cardHtml) {
	const titleMatch = cardHtml.match(TITLE_PATTERN);
	if (!titleMatch) return null;

	const title = stripAllergens(cleanHtmlText(titleMatch[1]));
	if (!title) return null;

	// Pictograms (vegan, Fisch, Neue Rezeptur, ...) carry a tooltip title,
	// the first other image is the photo of the dish.
	let image = null;
	const tags = [];
	for (const [tag] of cardHtml.matchAll(IMG_PATTERN)) {
		if (/data-toggle="tooltip"/i.test(tag)) {
			const tagTitle = getAttribute(tag, "title");
			if (tagTitle && !tags.includes(tagTitle)) tags.push(tagTitle);
		} else if (!image) {
			image = getAttribute(tag, "src");
		}
	}

	const sidesMatch = cardHtml.match(SIDES_PATTERN);
	const sides = sidesMatch
		? stripAllergens(cleanHtmlText(sidesMatch[1]))
				.split(",")
				.map((side) => side.trim())
				.filter((side) => side.length > 0)
		: [];

	// "3,80 / 6,50 / 8,60€" -> Studis / Mitarbeitende / Gäste
	const priceMatch = cardHtml.match(PRICE_PATTERN);
	const prices = priceMatch
		? cleanHtmlText(priceMatch[1])
				.replace(/€/g, "")
				.split("/")
				.map((price) => price.trim())
				.filter((price) => price.length > 0)
				.map((price) => `${price} €`)
		: [];

	return { title, image, sides, tags, prices };
}

export function parseMenu(html) {
	return html
		.split(CARD_SPLIT_PATTERN)
		.slice(1)
		.map(parseDish)
		.filter((dish) => dish !== null);
}
