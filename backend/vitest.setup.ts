import { afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

/*
 * Il secondo di serie dei `findBy*` basta a un file da solo e non alla suite:
 * con ventun file in parallelo una pagina AntD in jsdom impiega più di un
 * secondo ad arrivare al modulo di accesso dopo un 401, e il test cadeva solo
 * nella corsa completa. Il tetto del singolo test resta quello di
 * `vitest.config.ts`.
 */
configure({ asyncUtilTimeout: 5000 });

/*
 * jsdom non ha `matchMedia` ne' `ResizeObserver`, e AntD li interroga appena
 * monta un Layout o una Table: senza questi due stub ogni test muore prima
 * della prima asserzione, con un errore che parla di una funzione mancante e
 * non del componente in prova.
 */
window.matchMedia = (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
});

class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}

window.ResizeObserver = ResizeObserverStub;

afterEach(() => {
    cleanup();
});
