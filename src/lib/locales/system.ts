import type { LocaleModule } from './types';

/** The quick performance card under the chat, and the tab that raises it. */
export const system: LocaleModule = {
  en: {
    'sysq.show': 'Show system performance',
    'sysq.hide': 'Hide system performance',
    'sysq.title': 'System performance',
    'sysq.more': 'More detail',
    'sysq.resize': 'Drag to resize, or use the up and down arrow keys',
    'sysq.disk': 'Disk',
    'sysq.sharedMemory': 'Memory shared with the system',
    'sysq.partial': 'One reading could not be taken ({error}). The rest are up to date.',
    'sysq.gpuHint': 'NVIDIA cards are read through nvidia-smi, and the GPU of a Mac through ioreg.',
  },
  es: {
    'sysq.show': 'Mostrar el rendimiento del sistema',
    'sysq.hide': 'Ocultar el rendimiento del sistema',
    'sysq.title': 'Rendimiento del sistema',
    'sysq.more': 'Más detalle',
    'sysq.resize': 'Arrastra para cambiar el tamaño, o usa las flechas arriba y abajo',
    'sysq.disk': 'Disco',
    'sysq.sharedMemory': 'Memoria compartida con el sistema',
    'sysq.partial': 'No se ha podido tomar una lectura ({error}). El resto está al día.',
    'sysq.gpuHint': 'Las tarjetas NVIDIA se leen con nvidia-smi y la GPU de un Mac con ioreg.',
  },
};
