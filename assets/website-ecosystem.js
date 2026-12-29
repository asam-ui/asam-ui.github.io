(() => {
	const syncGuideEntry = () => {
		const page = document.querySelector('.eco-page');
		const fromGuide = new URLSearchParams(location.search).get('from') === 'guide';
		const guideEntry = /^(?:\/en)?\/getting-started\.html$/.test(location.pathname);
		for (const link of document.querySelectorAll('a[data-eco-entry]')) {
			link.setAttribute(
				'href',
				link.dataset.ecoEntry + (guideEntry || (page && fromGuide) ? '?from=guide' : '')
			);
			if (page) link.setAttribute('aria-current', 'page');
			else link.removeAttribute('aria-current');
		}
		if (!page) return;
		page.querySelector('[data-eco-guide]').hidden = !fromGuide;
		for (const link of page.querySelectorAll('a[data-eco-route]')) {
			const url = new URL(link.href);
			if (fromGuide) url.searchParams.set('from', 'guide');
			else url.searchParams.delete('from');
			link.setAttribute('href', url.pathname + url.search + url.hash);
		}
	};

	const highlightDirectory = () => {
		const links = Array.from(document.querySelectorAll('.eco-side a[href^="#"]'));
		if (!links.length) return;
		const reachedEnd =
			window.scrollY > 0 &&
			document.documentElement.scrollHeight - window.innerHeight - window.scrollY <= 1;
		const current = reachedEnd
			? links.at(-1)
			: (links.findLast(
					(link) =>
						document.getElementById(link.hash.slice(1)).getBoundingClientRect().top <
						160
				) ?? links[0]);
		for (const link of links) {
			if (link === current) link.setAttribute('aria-current', 'location');
			else link.removeAttribute('aria-current');
		}
	};

	function updatePage() {
		syncGuideEntry();
		highlightDirectory();
	}

	document.addEventListener('asam:page-commit', updatePage);
	window.addEventListener('pageshow', updatePage);
	window.addEventListener('scroll', highlightDirectory, { passive: true });
	updatePage();
})();
