// Before the app draws: the window in the last theme's color, so a dark theme doesn't start white.
(function () {
	var root = document.documentElement;
	try {
		var paint = JSON.parse(localStorage.getItem('OctaetherInk.Paint') || 'null');
		if (paint && typeof paint.background === 'string' && /^[#a-z0-9(),.%\s/-]{3,60}$/i.test(paint.background)) {
			root.style.backgroundColor = paint.background;
			root.style.colorScheme = paint.scheme === 'dark' ? 'dark' : 'light';
		}
	} catch (error) {
		// a browser that keeps nothing: drawn as it comes
	}
})();
