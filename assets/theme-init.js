(() => {
	const root = document.documentElement;
	const query = new URLSearchParams(location.search);
	const preview = /preview\.html$/.test(location.pathname) || window !== window.top;
	function saved(key) {
		try {
			return localStorage.getItem(key);
		} catch {
			return null;
		}
	}
	function restore() {
		let source;
		try {
			if (window !== window.parent) source = parent.document.documentElement.dataset;
		} catch {
			/* A different origin has its own preferences. */
		}
		const id =
			preview && query.has('preset')
				? query.get('preset')
				: (source?.asamTheme ?? saved('asam-site-preset'));
		root.dataset.asamTheme = ['classic', 'water'].includes(id) ? id : 'blue';
		const preference =
			(preview ? (query.get('theme') ?? source?.theme) : null) ??
			saved('asam-prototype-theme');
		root.dataset.appearanceMode = ['light', 'dark'].includes(preference)
			? preference
			: 'system';
		const concept = root.dataset.conceptHome ?? query.get('concept');
		const dark =
			concept === 'c' ||
			(concept !== 'b' && matchMedia('(prefers-color-scheme: dark)').matches);
		root.dataset.theme =
			root.dataset.appearanceMode === 'system' ? (dark ? 'dark' : 'light') : preference;
	}
	restore();
	if (!preview)
		addEventListener('pageshow', (event) => {
			if (event.persisted) restore();
		});
})();
