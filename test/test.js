fetch("https://meine-mensa.de/speiseplan_iframe", {
	method: "POST",
	headers: {
		"User-Agent":
			"Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0",
		Accept:
			"text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/png,image/svg+xml,*/*;q=0.8",
		"Accept-Language": "de,en-US;q=0.7,en;q=0.3",
		"Accept-Encoding": "gzip, deflate, br, zstd",
		"Content-Type": "application/x-www-form-urlencoded",
		Origin: "https://meine-mensa.de",
		Connection: "keep-alive",
		Referer: "https://meine-mensa.de/speiseplan_iframe",
		"Upgrade-Insecure-Requests": "1",
		"Sec-Fetch-Dest": "document",
		"Sec-Fetch-Mode": "navigate",
		"Sec-Fetch-Site": "same-origin",
		"Sec-Fetch-User": "?1",
		Priority: "u=0, i",
	},
	body: "date=2025-07-14&week=0&location_ids%5B%5D=14",
})
	.then((response) => response.text()) // Use response.json() if expecting JSON
	.then((data) => {
		// save the data to a file
		const fs = require("fs");
		fs.writeFileSync("menu_response.html", data);
		console.log("Menu response saved to menu_response.html");
	})
	.catch((error) => console.error("Error:", error));
