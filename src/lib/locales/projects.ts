import type { LocaleModule } from './types';

/** Project pages: the documents and instructions of one project. Keys start with `projects.`. */
export const projects: LocaleModule = {
  en: {
    'projects.chats': 'Chats',
    'projects.noChats': 'No chats in this project yet. Start one and it is filed here.',
    'projects.documents': 'Documents',
    'projects.documentsHint': "Files NOVA can read in this project's chats.",
    'projects.instructions': 'Instructions',
    'projects.instructionsHint': 'What NOVA should always keep in mind in this project.',
  },
  es: {
    'projects.chats': 'Chats',
    'projects.noChats': 'Este proyecto aún no tiene chats. Empieza uno y se archivará aquí.',
    'projects.documents': 'Documentos',
    'projects.documentsHint': 'Archivos que NOVA puede leer en los chats de este proyecto.',
    'projects.instructions': 'Instrucciones',
    'projects.instructionsHint': 'Lo que NOVA debe tener siempre presente en este proyecto.',
  },
};
