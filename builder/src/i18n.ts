import previewUi from './locales/pl-preview-ui';
import identity from './locales/pl-identity';
import schema from './locales/pl-schema';
import controls from './locales/pl-controls';
import screens from './locales/pl-screens';
import editor from './locales/pl-editor';
import { PLUGIN_NAMES_PL } from './locales/plugins';
import type { AdminLanguage } from './contexts/AdminPreferencesContext';
import { useCallback } from 'react';
import { useAdminPreferences } from './contexts/AdminPreferencesContext';

const pl = {
  'nav.dashboard': 'Pulpit',
  'nav.pages': 'Strony',
  'nav.blog': 'Blog',
  'nav.media': 'Media',
  'nav.plugins': 'Wtyczki',
  'nav.main': 'Główna nawigacja',
  'nav.close': 'Zamknij nawigację',
  'nav.expand': 'Rozwiń nawigację',
  'nav.collapse': 'Zwiń nawigację',
  'brand.panel': 'Panel administracyjny',
  'account.menu': 'Menu konta',
  'account.actions': 'Działania na koncie',
  'account.close': 'Zamknij menu konta',
  'account.settings': 'Ustawienia administratora',
  'account.settingsHint': 'Wygląd, język i region',
  'account.support': 'Pomoc',
  'account.supportHint': 'Pomoc i rozwiązywanie problemów',
  'account.logout': 'Wyloguj się',
  'account.logoutHint': 'Zakończ tę sesję',
  'account.options': 'Opcje konta',
  'role.admin': 'Administrator',
  'role.editor': 'Redaktor',
  'dashboard.overview': 'Przegląd',
  'dashboard.welcome': 'Witaj ponownie',
  'dashboard.intro':
    'Zarządzaj treścią, wyglądem i rozszerzeniami strony w jednym miejscu.',
  'dashboard.quick': 'Szybkie działania',
  'dashboard.quickHint': 'Przejdź do najczęściej używanych obszarów strony.',
  'dashboard.pages': 'Zarządzaj stronami',
  'dashboard.pagesHint': 'Twórz strony i edytuj układ witryny.',
  'dashboard.blog': 'Zarządzaj blogiem',
  'dashboard.blogHint': 'Pisz, publikuj i aktualizuj wpisy.',
  'dashboard.settings': 'Otwórz ustawienia',
  'dashboard.settingsHint': 'Zmień motyw strony i preferencje panelu.',
  'palette.add': 'Dodaj element',
  'palette.types': 'Typy elementów',
  'palette.layout': 'Układ',
  'palette.sections': 'Sekcje',
  'palette.content': 'Treść',
  'palette.blog': 'Blog',
  'palette.advanced': 'Zaawansowane',
  'palette.row': 'Wiersz',
  'palette.rowHint': 'Ułóż elementy obok siebie',
  'palette.column': 'Kolumna',
  'palette.columnHint': 'Ułóż elementy jeden pod drugim',
  'palette.empty': 'Brak elementów w tej kategorii.',
  'settings.title': 'Ustawienia',
  'settings.personal': 'Osobiste',
  'settings.preferences': 'Preferencje',
  'settings.preferencesHint': 'Wygląd i region',
  'settings.security': 'Bezpieczeństwo',
  'settings.securityHint': 'Hasło i sesje',
  'settings.administration': 'Administracja',
  'settings.users': 'Konta użytkowników',
  'settings.usersHint': 'Role i dostęp',
  'settings.audit': 'Dziennik audytu',
  'settings.auditHint': 'Bezpieczeństwo i zmiany',
  'settings.email': 'Wysyłka e-maili',
  'settings.emailHint': 'SMTP i diagnostyka',
  'settings.more': 'Wraz z rozwojem CMS pojawią się tutaj kolejne ustawienia.',
  'settings.yourPreferences': 'Twoje preferencje',
  'settings.preferencesDescription':
    'Dostosuj wygląd interfejsu CMS i sposób formatowania informacji.',
  'settings.appearance': 'Wygląd edytora',
  'settings.appearanceHint':
    'Zmienia tylko interfejs CMS. Motyw witryny ustawisz w ustawieniach strony.',
  'settings.system': 'Użyj ustawienia systemowego',
  'settings.light': 'Jasny',
  'settings.dark': 'Ciemny',
  'settings.currently': 'Obecnie',
  'settings.languageRegion': 'Język i region',
  'settings.languageRegionHint':
    'Wybierz język oraz sposób wyświetlania dat i informacji regionalnych.',
  'settings.adminLanguage': 'Język panelu',
  'settings.languageHint':
    'Zmiana języka jest stosowana od razu w panelu administracyjnym.',
  'settings.dateFormat': 'Format daty',
  'settings.timezone': 'Strefa czasowa',
  'settings.languageDefault': 'Domyślny dla języka',
  'pages.loading': 'Ładowanie…',
  'pages.eyebrow': 'Treść witryny',
  'pages.title': 'Strony',
  'pages.intro': 'Twórz, porządkuj i edytuj strony swojej witryny.',
  'pages.create': 'Utwórz stronę',
  'pages.createNotFound': 'Utwórz stronę błędu 404',
  'pages.createTitle': 'Utwórz nową stronę',
  'pages.cancel': 'Anuluj',
  'pages.creating': 'Tworzenie…',
  'pages.template': 'Zacznij od szablonu',
  'pages.blank': 'Pusta strona',
  'pages.blankHint': 'Pusta strona bez elementów.',
  'pages.templatesLoading': 'Ładowanie szablonów…',
  'pages.pageTitle': 'Nazwa robocza',
  'pages.pageTitlePlaceholder': 'np. O nas',
  'pages.pageTitleHint': 'Ułatwia rozpoznanie strony w edytorze.',
  'pages.route': 'Ścieżka (URL)',
  'pages.routePlaceholder': 'np. /o-nas',
  'pages.routeHint': 'Musi zaczynać się od /',
  'pages.orderHint':
    'Przeciągnij strony, aby ustawić kolejność. Zmiany zapisują się automatycznie.',
  'pages.empty': 'Nie ma jeszcze żadnych stron. Utwórz pierwszą!',
  'pages.notFound': 'Strona nieznaleziona',
  'pages.test': 'Testuj',
  'pages.edit': 'Edytuj',
  'pages.delete': 'Usuń',
  'pages.home': 'Strona główna',
  'pages.deleteConfirm': 'Czy na pewno chcesz usunąć tę stronę?',
  'pages.routeError': 'Ścieżka musi zaczynać się od /',
} as const;

const shared: Record<string, string> = {
  'Page layers': 'Warstwy strony',
  'Page elements': 'Elementy strony',
  'Page layout': 'Układ strony',
  'Page settings': 'Ustawienia strony',
  Navigation: 'Nawigacja',
  Footer: 'Stopka',
  Row: 'Wiersz',
  Column: 'Kolumna',
  Unknown: 'Nieznany element',
  settings: 'ustawienia',
  'site layer': 'warstwa witryny',
  container: 'kontener',
  layout: 'układ',
  Collapse: 'Zwiń',
  Expand: 'Rozwiń',
  'Expand layers panel': 'Rozwiń panel warstw',
  'Collapse layers panel': 'Zwiń panel warstw',
  'Collapse all': 'Zwiń wszystko',
  'Expand all': 'Rozwiń wszystko',
  Global: 'Cała witryna',
  'This page': 'Ta strona',
  'No page content yet': 'Ta strona nie ma jeszcze treści',
};

const interfaceTranslations: Record<string, string> = {
  ...schema,
  ...screens,
  ...controls,
  ...editor,
  ...shared,
  ...identity,
  ...previewUi,
};

export type TranslationParams = Record<string, string | number>;

/** Translate interface text only; content and persisted values stay untouched. */
export function translateText(
  english: string,
  language: AdminLanguage,
  params: TranslationParams = {}
): string {
  const translated =
    language === 'pl'
      ? Object.prototype.hasOwnProperty.call(interfaceTranslations, english)
        ? interfaceTranslations[english]
        : english
      : english;
  return translated.replace(/\{(\w+)\}/g, (token, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key)
      ? String(params[key])
      : token
  );
}

export function getPluginLabel(
  id: string,
  fallback: string,
  language: AdminLanguage
): string {
  return language === 'pl' &&
    Object.prototype.hasOwnProperty.call(PLUGIN_NAMES_PL, id)
    ? PLUGIN_NAMES_PL[id]
    : fallback;
}

export type TranslationKey = keyof typeof pl;

export function useI18n() {
  const { preferences } = useAdminPreferences();
  const t = useCallback(
    (key: TranslationKey, english: string) =>
      preferences.language === 'pl' ? pl[key] : english,
    [preferences.language]
  );
  const text = useCallback(
    (english: string, params?: TranslationParams) =>
      translateText(english, preferences.language, params),
    [preferences.language]
  );
  return { t, text, language: preferences.language };
}
