import type { LocaleModule } from './types';

/** The diagram viewer: the pan-and-zoom canvas and its controls. Keys start with `viewer.`. */
export const viewer: LocaleModule = {
  en: {
    'viewer.diagram': 'Diagram',
    'viewer.role': 'diagram viewer',
    'viewer.instructions':
      'Drag to move the diagram. With the keyboard: arrow keys move it, plus and minus zoom, 0 fits it in view and 1 shows it at actual size.',
    'viewer.toolbar': 'Viewer controls',
    'viewer.zoomIn': 'Zoom in',
    'viewer.zoomOut': 'Zoom out',
    'viewer.resetZoom': 'Zoom {percent}%. Reset to 100%',
    'viewer.fit': 'Fit to view',
    'viewer.fitShort': 'Fit',
    'viewer.expand': 'Open in the viewer',
    'viewer.close': 'Close the viewer',
    'viewer.download': 'Download SVG',
    'viewer.hint': 'Drag to move · Scroll to zoom · Double-click to zoom in · 0 to fit',
    'viewer.hintTouch': 'Drag to move · Pinch to zoom · Double-tap to zoom in',
    'viewer.rendering': 'Drawing the diagram…',
  },
  es: {
    'viewer.diagram': 'Diagrama',
    'viewer.role': 'visor de diagramas',
    'viewer.instructions':
      'Arrastra para mover el diagrama. Con el teclado: las flechas lo mueven, más y menos cambian el zoom, 0 lo ajusta a la vista y 1 lo muestra a tamaño real.',
    'viewer.toolbar': 'Controles del visor',
    'viewer.zoomIn': 'Acercar',
    'viewer.zoomOut': 'Alejar',
    'viewer.resetZoom': 'Zoom {percent} %. Volver al 100 %',
    'viewer.fit': 'Ajustar a la vista',
    'viewer.fitShort': 'Ajustar',
    'viewer.expand': 'Abrir en el visor',
    'viewer.close': 'Cerrar el visor',
    'viewer.download': 'Descargar SVG',
    'viewer.hint': 'Arrastra para mover · Desplaza para hacer zoom · Doble clic para acercar · 0 para ajustar',
    'viewer.hintTouch': 'Arrastra para mover · Pellizca para hacer zoom · Doble toque para acercar',
    'viewer.rendering': 'Dibujando el diagrama…',
  },
};
