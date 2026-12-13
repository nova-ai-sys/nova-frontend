import type { LocaleModule } from './types';

/**
 * The cards NOVA shows inside a chat to ask the user something: connect an
 * account, or create an automation it has just understood.
 */
export const chat: LocaleModule = {
  en: {
    'chatcard.connect.title': 'Connect with {service}',
    'chatcard.connect.google': 'So NOVA can read and send your Gmail, see your calendar and open your Drive files.',
    'chatcard.connect.microsoft': 'So NOVA can read and send your Outlook mail, see your calendar and open your OneDrive files.',
    'chatcard.connect.github': 'So NOVA can see your repositories, issues and pull requests.',
    'chatcard.connect.privacy': 'You sign in on {service}’s own page. The access stays on this computer.',
    'chatcard.connect.notNow': 'Not now',
    'chatcard.connect.checking': 'Telling NOVA…',
    'chatcard.connect.notYet': '{service} is not connected yet. Finish signing in and try again.',
    'chatcard.connect.setup': '{service} needs a one-time setup on this computer before you can sign in.',
    'chatcard.connect.setupAction': 'Set it up in Connections',
    'chatcard.connect.setupDone': 'I have connected it',
    'chatcard.automation.title': 'Create this automation?',
    'chatcard.automation.explain': 'This is what NOVA understood. Nothing is created until you say so.',
    'chatcard.automation.what': 'NOVA will',
    'chatcard.automation.when': 'When',
    'chatcard.automation.timezone': 'Time zone',
    'chatcard.automation.create': 'Create',
    'chatcard.automation.creating': 'Creating…',
    'chatcard.automation.cancel': 'Cancel',
    'chatcard.failed': 'That did not work. Please try again.',
  },
  es: {
    'chatcard.connect.title': 'Conéctate con {service}',
    'chatcard.connect.google': 'Para que NOVA pueda leer y enviar tu correo de Gmail, ver tu calendario y abrir tus archivos de Drive.',
    'chatcard.connect.microsoft': 'Para que NOVA pueda leer y enviar tu correo de Outlook, ver tu calendario y abrir tus archivos de OneDrive.',
    'chatcard.connect.github': 'Para que NOVA pueda ver tus repositorios, incidencias y pull requests.',
    'chatcard.connect.privacy': 'Inicias sesión en la página de {service}. El acceso se queda en este ordenador.',
    'chatcard.connect.notNow': 'Ahora no',
    'chatcard.connect.checking': 'Avisando a NOVA…',
    'chatcard.connect.notYet': '{service} todavía no está conectado. Termina de iniciar sesión e inténtalo de nuevo.',
    'chatcard.connect.setup': '{service} necesita una configuración inicial en este ordenador antes de poder iniciar sesión.',
    'chatcard.connect.setupAction': 'Configurarlo en Conexiones',
    'chatcard.connect.setupDone': 'Ya lo he conectado',
    'chatcard.automation.title': '¿Crear esta automatización?',
    'chatcard.automation.explain': 'Esto es lo que NOVA ha entendido. No se crea nada hasta que lo confirmes.',
    'chatcard.automation.what': 'NOVA hará',
    'chatcard.automation.when': 'Cuándo',
    'chatcard.automation.timezone': 'Zona horaria',
    'chatcard.automation.create': 'Crear',
    'chatcard.automation.creating': 'Creando…',
    'chatcard.automation.cancel': 'Cancelar',
    'chatcard.failed': 'No ha funcionado. Inténtalo de nuevo.',
  },
};
