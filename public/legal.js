// Builds the contents list from the section headings and highlights the section in view.
(function () {
	var doc = document.querySelector(".legal-doc");
	var toc = document.querySelector(".toc");
	if (!doc || !toc) return;

	var headings = Array.prototype.slice.call(doc.querySelectorAll("h2"));
	var list = document.createElement("ol");

	headings.forEach(function (h, i) {
		if (!h.id) {
			h.id = "section-" + (i + 1);
		}
		var li = document.createElement("li");
		var a = document.createElement("a");
		a.href = "#" + h.id;
		a.textContent = h.textContent.replace(/^\d+\.\s*/, "");
		li.appendChild(a);
		list.appendChild(li);
	});

	var title = document.createElement("h4");
	title.textContent = "On this page";
	toc.appendChild(title);
	toc.appendChild(list);

	if ("IntersectionObserver" in window) {
		var links = list.querySelectorAll("a");
		var observer = new IntersectionObserver(
			function (entries) {
				entries.forEach(function (entry) {
					if (!entry.isIntersecting) return;
					links.forEach(function (link) {
						link.classList.toggle("active", link.getAttribute("href") === "#" + entry.target.id);
					});
				});
			},
			{ rootMargin: "-80px 0px -70% 0px" }
		);
		headings.forEach(function (h) {
			observer.observe(h);
		});
	}
})();
