const fs = require("fs");

// Read the HTML response
const html = fs.readFileSync("menu_response.html", "utf8");

function cleanHtmlText(text) {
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

// Parse HTML to extract menu items based on the actual structure
const foodContainerPattern =
	/<div class="col-md-6 col-lg-4 mt-3">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<\/div>/gi;
const namePattern =
	/<p[^>]*class="[^"]*food_title[^"]*"[^>]*>\s*(.*?)\s*<\/p>/i;
const pricePattern =
	/<p[^>]*class="[^"]*font-weight-bold text-dark prices[^"]*"[^>]*>\s*([^\/]+)/i;
const imagePattern =
	/<img[^>]*src="([^"]*)"[^>]*title="([^"]*)"[^>]*alt="([^"]*)"[^>]*\/>/i;

const foodContainers = html.match(foodContainerPattern) || [];

console.log(`Found ${foodContainers.length} food containers`);

// Alternative approach: find all food titles and prices separately, then match them
const titlePattern =
	/<p[^>]*class="[^"]*food_title[^"]*"[^>]*>\s*(.*?)\s*<\/p>/gi;
const pricePatternGlobal =
	/<p[^>]*class="[^"]*font-weight-bold text-dark prices[^"]*"[^>]*>\s*([^\/]+)/gi;

const titles = [...html.matchAll(titlePattern)];
console.log(titles);
const prices = [...html.matchAll(pricePatternGlobal)];

console.log(`Found ${titles.length} titles and ${prices.length} prices`);

for (let i = 0; i < titles.length; i++) {
	const title = cleanHtmlText(titles[i][1]).trim();
	const price =
		i < prices.length ? `${cleanHtmlText(prices[i][1]).trim()}€` : "";

	console.log(`${i + 1}. ${title} - ${price}`);
}
