import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { beforeAll, describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = __dirname;

function loadCalculateQuote() {
    const code = readFileSync(join(root, 'calculator.js'), 'utf8');
    const ctx = vm.createContext({});
    vm.runInContext(code, ctx, { filename: 'calculator.js' });
    if (typeof ctx.calculateQuote !== 'function') {
        throw new Error('calculateQuote not found after eval');
    }
    return ctx.calculateQuote;
}

function loadDataBundles() {
    const productRaw = JSON.parse(readFileSync(join(root, 'public/data/product.json'), 'utf8'));
    const portsDoc = JSON.parse(readFileSync(join(root, 'public/data/ports.json'), 'utf8'));
    const ins = JSON.parse(readFileSync(join(root, 'public/data/insurance.json'), 'utf8'));
    return {
        product: {
            name: productRaw.name,
            unitPrice: productRaw.unitPrice,
            cbmPerCarton: productRaw.cbmPerCarton,
            setsPer20GP: productRaw.setsPer20GP,
            setsPer40GP: productRaw.setsPer40GP,
            setsPer40HQ: productRaw.setsPer40HQ
        },
        portDataMap: portsDoc.PORT_DATA,
        railwayData: portsDoc.RAILWAY_DATA,
        insuranceRates: ins.rates,
        addonRates: ins.addonRates
    };
}

const baseState = {
    quantity: 100,
    countryCode: 'ASIA',
    portCode: 'SIN',
    selectedMainInsurance: 'WPA',
    selectedAddons: [],
    customAddons: [],
    currentLang: 'en',
    currentCurrency: 'USD',
    exchangeRate: 7.2
};

describe('calculateQuote', () => {
    let calculateQuote;
    let dataBundles;

    beforeAll(() => {
        calculateQuote = loadCalculateQuote();
        dataBundles = loadDataBundles();
    });

    it('returns null when quantity is 0', () => {
        const r = calculateQuote(Object.assign({}, baseState, { quantity: 0 }), dataBundles);
        expect(r).toBeNull();
    });

    it('returns null when country is missing', () => {
        const r = calculateQuote(Object.assign({}, baseState, { countryCode: '' }), dataBundles);
        expect(r).toBeNull();
    });

    it('returns null when port is missing', () => {
        const r = calculateQuote(Object.assign({}, baseState, { portCode: '' }), dataBundles);
        expect(r).toBeNull();
    });

    it('computes FOB as quantity × unit price', () => {
        const r = calculateQuote(baseState, dataBundles);
        expect(r).not.toBeNull();
        expect(r.fobTotal).toBe(100 * 40);
        expect(r.totalCbm).toBeCloseTo(100 * 0.076, 5);
    });

    it('CFR exceeds FOB for sea route (freight > 0)', () => {
        const r = calculateQuote(baseState, dataBundles);
        expect(r.cfr).toBeGreaterThan(r.fobTotal);
        expect(r.bestFreight).toBeGreaterThan(0);
    });

    it('railway mode uses EUR insurance rates and returns a result', () => {
        const r = calculateQuote(
            Object.assign({}, baseState, {
                countryCode: 'EUR-RAIL',
                portCode: 'MALA'
            }),
            dataBundles
        );
        expect(r).not.toBeNull();
        expect(r.countryCode).toBe('EUR-RAIL');
        expect(r.cfr).toBeGreaterThanOrEqual(r.fobTotal);
    });

    it('railway shipping table includes LCL and FCL rows like sea ports', () => {
        const r = calculateQuote(
            Object.assign({}, baseState, {
                countryCode: 'EUR-RAIL',
                portCode: 'DUIS',
                quantity: 300
            }),
            dataBundles
        );
        expect(r).not.toBeNull();
        const keys = r.displayOptions.map((o) => o.key);
        expect(keys).toContain('LCL');
        expect(keys).toContain('40HQ');
        expect(keys.length).toBeGreaterThanOrEqual(3);
    });

    it('add-ons increase total insurance rate', () => {
        const base = calculateQuote(baseState, dataBundles);
        const withWar = calculateQuote(
            Object.assign({}, baseState, { selectedAddons: ['war'] }),
            dataBundles
        );
        expect(withWar.totalRate).toBeGreaterThan(base.totalRate);
    });

    it('emits three insurance comparison rows when main coverage selected', () => {
        const r = calculateQuote(baseState, dataBundles);
        expect(r.insuranceComparisons).toHaveLength(3);
        expect(r.insuranceComparisons[0].name).toBe('mainOnly');
    });

    it('custom add-on increases total rate', () => {
        const plain = calculateQuote(
            Object.assign({}, baseState, { selectedMainInsurance: null }),
            dataBundles
        );
        const custom = calculateQuote(
            Object.assign({}, baseState, {
                selectedMainInsurance: null,
                customAddons: [{ id: 'x', name: 'x', rate: 0.001 }]
            }),
            dataBundles
        );
        expect(custom.totalRate).toBeGreaterThan(plain.totalRate);
    });
});

