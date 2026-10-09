// Run with: gjs -m test/test_parsing.js [path/to/response.html]
// Defaults to menu_response.html (see test/test.js for fetching a fresh one).
import GLib from "gi://GLib";
import System from "system";

import { parseMenu } from "../parser.js";

const path = ARGV[0] ?? "menu_response.html";
const [, bytes] = GLib.file_get_contents(path);
const html = new TextDecoder("utf-8").decode(bytes);

const dishes = parseMenu(html);
console.log(`Found ${dishes.length} dishes in ${path}`);

let failures = 0;
dishes.forEach((dish, i) => {
	console.log(`${i + 1}. ${dish.title}`);
	console.log(`   Preise: ${dish.prices.join(" / ")}`);
	if (dish.sides.length) console.log(`   Wahlbeilagen: ${dish.sides.join(", ")}`);
	if (dish.tags.length) console.log(`   Tags: ${dish.tags.join(", ")}`);
	console.log(`   Bild: ${dish.image}`);

	if (dish.prices.length !== 3) {
		console.error(`   ✗ expected 3 prices, got ${dish.prices.length}`);
		failures++;
	}
	if (/[[\]<>]/.test(dish.title + dish.sides.join(""))) {
		console.error("   ✗ leftover markup or allergen markers");
		failures++;
	}
});

if (dishes.length === 0 || failures > 0) System.exit(1);
