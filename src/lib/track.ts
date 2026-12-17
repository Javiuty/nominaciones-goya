// Eventos propios para Umami (el script se carga en Layout.astro desde /stats/script.js).
// Si Umami no está cargado (desarrollo, bloqueador, servicio caído) no hace nada ni rompe la página.

declare global {
	interface Window {
		umami?: { track: (event: string, data?: Record<string, string | number>) => void };
	}
}

export function track(event: string, data?: Record<string, string | number>) {
	try {
		window.umami?.track(event, data);
	} catch {
		// La analítica nunca debe afectar al funcionamiento de la web
	}
}
