import type { LocaleModule } from './types';

/** Personalisation: the initial prompt and the profile. Keys start with `perso.`. */
export const perso: LocaleModule = {
  en: {
    'perso.title': 'Personalisation',
    'perso.subtitle': 'How NOVA should behave, and what it knows about you.',
    'perso.documents': 'What to edit',
    'perso.tabUnsaved': '{name} (not saved)',
    'perso.examples': 'Show examples',
    'perso.instructions.title': 'How NOVA should behave',
    'perso.instructions.help':
      'NOVA reads this before every conversation. Write, in your own words, how you want it to talk and what it should always or never do.',
    'perso.instructions.example1': 'Answer briefly and get to the point.',
    'perso.instructions.example2': 'Always reply in British English, even if I write in another language.',
    'perso.instructions.example3': 'Ask me before sending an email or changing my calendar.',
    'perso.instructions.placeholder': 'For example:\n\n- Answer briefly and get to the point.\n- Ask me before sending an email.',
    'perso.profile.title': 'What NOVA knows about you',
    'perso.profile.help':
      'Facts about you that help NOVA give better answers. Add, correct or delete anything: this is your page.',
    'perso.profile.example1': 'I live in Valencia and work as a nurse on night shifts.',
    'perso.profile.example2': 'I am vegetarian and allergic to nuts.',
    'perso.profile.example3': 'My sister is called Ana; her birthday is on 3 May.',
    'perso.profile.placeholder': 'For example:\n\n- I live in Valencia.\n- I am vegetarian.',
    'perso.profile.learnt':
      'NOVA also writes here what it learns from your chats, under the heading "Learnt by NOVA". Each line ends with a "source" link: open the preview and select it to see the conversation it came from.',
    'perso.allSaved': 'All changes saved',
    'perso.saveFailed': 'Your changes could not be saved. They are still here: please try again.',
    'perso.loadFailed': 'This page could not be loaded.',
    'perso.conflictTitle': 'This page was changed somewhere else',
    'perso.conflictBody':
      'NOVA or another app changed it while you were editing, so your changes were not saved. Load the newest version (your changes here are lost), or keep yours (the other changes are lost).',
    'perso.conflictReload': 'Load the newest version',
    'perso.conflictKeepMine': 'Keep mine',
    'perso.plainFiles':
      'This page is a plain text file, {file}, in your NOVA brain folder. You can also edit it in Obsidian or any text editor.',
    'perso.shortcut': 'Press Ctrl+S (⌘S on a Mac) to save.',
    'perso.leaveTitle': 'Leave without saving?',
    'perso.leaveBody': 'You have changes that are not saved. If you leave now, they are lost.',
    'perso.leaveConfirm': 'Leave without saving',
  },
  es: {
    'perso.title': 'Personalización',
    'perso.subtitle': 'Cómo debe comportarse NOVA y qué sabe de ti.',
    'perso.documents': 'Qué editar',
    'perso.tabUnsaved': '{name} (sin guardar)',
    'perso.examples': 'Ver ejemplos',
    'perso.instructions.title': 'Cómo debe comportarse NOVA',
    'perso.instructions.help':
      'NOVA lee esto antes de cada conversación. Escribe, con tus palabras, cómo quieres que te hable y qué debe hacer siempre o nunca.',
    'perso.instructions.example1': 'Responde de forma breve y ve al grano.',
    'perso.instructions.example2': 'Contesta siempre en español, aunque yo escriba en otro idioma.',
    'perso.instructions.example3': 'Pregúntame antes de enviar un correo o cambiar mi calendario.',
    'perso.instructions.placeholder': 'Por ejemplo:\n\n- Responde de forma breve y ve al grano.\n- Pregúntame antes de enviar un correo.',
    'perso.profile.title': 'Qué sabe NOVA de ti',
    'perso.profile.help':
      'Datos sobre ti que ayudan a NOVA a responder mejor. Añade, corrige o borra lo que quieras: esta página es tuya.',
    'perso.profile.example1': 'Vivo en Valencia y trabajo de enfermera en turno de noche.',
    'perso.profile.example2': 'Soy vegetariana y alérgica a los frutos secos.',
    'perso.profile.example3': 'Mi hermana se llama Ana; su cumpleaños es el 3 de mayo.',
    'perso.profile.placeholder': 'Por ejemplo:\n\n- Vivo en Valencia.\n- Soy vegetariana.',
    'perso.profile.learnt':
      'NOVA también escribe aquí lo que aprende en tus chats, bajo el título «Learnt by NOVA». Cada línea termina con un enlace «source»: abre la vista previa y selecciónalo para ver la conversación de la que salió.',
    'perso.allSaved': 'Todos los cambios guardados',
    'perso.saveFailed': 'No se han podido guardar tus cambios. Siguen aquí: inténtalo de nuevo.',
    'perso.loadFailed': 'No se ha podido cargar esta página.',
    'perso.conflictTitle': 'Esta página se ha cambiado en otro sitio',
    'perso.conflictBody':
      'NOVA u otra aplicación la ha cambiado mientras editabas, así que tus cambios no se han guardado. Carga la versión más reciente (se pierden tus cambios de aquí) o conserva la tuya (se pierden los otros cambios).',
    'perso.conflictReload': 'Cargar la versión más reciente',
    'perso.conflictKeepMine': 'Conservar la mía',
    'perso.plainFiles':
      'Esta página es un archivo de texto, {file}, en la carpeta del cerebro de NOVA. También puedes editarla en Obsidian o en cualquier editor de texto.',
    'perso.shortcut': 'Pulsa Ctrl+S (⌘S en Mac) para guardar.',
    'perso.leaveTitle': '¿Salir sin guardar?',
    'perso.leaveBody': 'Tienes cambios sin guardar. Si sales ahora, se pierden.',
    'perso.leaveConfirm': 'Salir sin guardar',
  },
};
