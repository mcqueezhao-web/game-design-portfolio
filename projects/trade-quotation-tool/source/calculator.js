/**
 * ICE TRIP — pure quote calculation (C4).
 * calculateQuote(state, dataBundles) -> result | null
 *
 * state: quantity, countryCode, portCode, selectedMainInsurance, selectedAddons[],
 *        customAddons[], currentLang, currentCurrency, exchangeRate,
 *        grossWeightTon (optional, 择大计费用：与体积重取大)
 *
 * dataBundles: product, portDataMap, railwayData, insuranceRates, addonRates
 *
 * 港口运价（PORT_DATA / RAILWAY_DATA 各港）建议统一字段，便于海运/铁路一视同仁扩展：
 * - lcl, gp20, hq40（必填；gp40 可省略，由 gp20/hq40 推算）
 * - minBillableCbm：拼箱最低计费体积（铁路常见 1；海运默认 0 表示不强制）
 * - handlingFeeLt0_5 / handlingFeeLt3 / handlingFeeGt3：铁路拼箱阶梯操作费（美元/票），缺省 50/100/150
 * - fuelSurchargePct：燃油类附加占基础运费比例（如 0.06），缺省 0
 * - borderFeePerFclUsd：整箱每柜边境换装等固定附加（美元/柜），缺省 0
 */
function calculateQuote(state, dataBundles) {
    var quantity = state.quantity;
    var countryCode = state.countryCode;
    var portCode = state.portCode;
    var selectedMainInsurance = state.selectedMainInsurance;
    var selectedAddons = state.selectedAddons || [];
    var customAddons = state.customAddons || [];
    var currentLang = state.currentLang;
    var currentCurrency = state.currentCurrency;
    var exchangeRate = state.exchangeRate;
    var grossWeightTon = state.grossWeightTon;

    var product = dataBundles.product;
    var PORT_DATA = dataBundles.portDataMap;
    var RAILWAY_DATA = dataBundles.railwayData;
    var INSURANCE_RATES = dataBundles.insuranceRates;
    var ADDON_RATES = dataBundles.addonRates;

    if (!product || !quantity || quantity <= 0) return null;
    if (!countryCode || !portCode) return null;

    function num(v, defaultVal) {
        if (v == null || v === '' || isNaN(Number(v))) return defaultVal;
        return Number(v);
    }

    function applyFuelSurcharge(baseUsd, portData) {
        var f = num(portData.fuelSurchargePct, 0);
        if (f <= 0) return baseUsd;
        return baseUsd * (1 + f);
    }

    function borderTotal(portData, hqN, gp40N, gp20N) {
        var b = num(portData.borderFeePerFclUsd, 0);
        if (b <= 0) return 0;
        return b * (hqN + gp40N + gp20N);
    }

    /** 铁路拼箱：阶梯操作费（美元/票） */
    function railHandlingFeeUsd(billableCbm, portData) {
        if (!portData.isRailway) return 0;
        var a = num(portData.handlingFeeLt0_5, 50);
        var mid = num(portData.handlingFeeLt3, 100);
        var c = num(portData.handlingFeeGt3, 150);
        if (billableCbm < 0.5) return a;
        if (billableCbm <= 3) return mid;
        return c;
    }

    /**
     * 拼箱计费体积：择大 — 铁路 1m³≈1计费吨，故与实重(吨)取大；再与最低计费立方取大。
     * 海运默认 minBillableCbm=0，且仅用货量体积（与历史行为一致，除非港点配置 minBillableCbm 或传入实重）。
     */
    function billableCbmForLcl(totalCbm, portData) {
        var minB = num(portData.minBillableCbm, 0);
        var wt = grossWeightTon != null ? num(grossWeightTon, 0) : 0;
        var volEquiv = totalCbm;
        if (portData.isRailway) {
            volEquiv = Math.max(totalCbm, wt);
        } else if (wt > 0) {
            volEquiv = Math.max(totalCbm, wt);
        }
        if (minB > 0) return Math.max(minB, volEquiv);
        return volEquiv;
    }

    function lclLinehaulAndHandling(totalCbm, portData) {
        var bill = billableCbmForLcl(totalCbm, portData);
        var line = bill * num(portData.lcl, 0);
        var handling = railHandlingFeeUsd(bill, portData);
        return { billableCbm: bill, linehaul: line, handling: handling, subtotal: line + handling };
    }

    var fobTotal = quantity * product.unitPrice;
    var totalCbm = quantity * product.cbmPerCarton;

    var portData;
    var isRailwayMode = false;
    if (countryCode === 'EUR-RAIL') {
        portData = RAILWAY_DATA['EUR-RAIL'].ports[portCode];
        isRailwayMode = true;
    } else {
        portData = PORT_DATA[countryCode].ports[portCode];
    }

    var portTariff = Object.assign({}, portData, { isRailway: isRailwayMode });

    var lclRate = num(portTariff.lcl, NaN);
    if (isNaN(lclRate)) {
        lclRate = 0;
    }

    var gp20Freight = num(portTariff.gp20, 0);
    var hq40Freight = num(portTariff.hq40, 0);
    var gp40Freight = num(portTariff.gp40, Math.round((gp20Freight + hq40Freight) / 2));

    var lclPack = lclLinehaulAndHandling(totalCbm, portTariff);
    var lclFreightTotal = lclRate > 0 || portTariff.isRailway ? applyFuelSurcharge(lclPack.subtotal, portTariff) : 0;

    var hq40Count = Math.floor(quantity / product.setsPer40HQ);
    var remaining = quantity % product.setsPer40HQ;
    var gp40Count = Math.floor(remaining / product.setsPer40GP);
    remaining = remaining % product.setsPer40GP;
    var gp20Count = Math.floor(remaining / product.setsPer20GP);
    var remainingLCL = remaining % product.setsPer20GP;
    var lclCbm = remainingLCL * product.cbmPerCarton;

    var lclRemainderPack = lclCbm > 0 ? lclLinehaulAndHandling(lclCbm, portTariff) : { subtotal: 0 };
    var lclRemainderRaw = lclCbm > 0 ? lclRemainderPack.subtotal : 0;

    function fclOneBox(boxUsd) {
        var withBorder = boxUsd + num(portTariff.borderFeePerFclUsd, 0);
        return applyFuelSurcharge(withBorder, portTariff);
    }

    var fclBoxesRaw =
        hq40Count * hq40Freight +
        gp40Count * gp40Freight +
        gp20Count * gp20Freight;
    var fclComboRaw = fclBoxesRaw + borderTotal(portTariff, hq40Count, gp40Count, gp20Count) + lclRemainderRaw;
    var fclComboFreight = applyFuelSurcharge(fclComboRaw, portTariff);

    var lclRow = {
        name: 'LCL',
        cost: lclFreightTotal,
        details: ''
    };
    if (portTariff.isRailway) {
        lclRow.lclDetailKind = 'rail';
        lclRow.lclDetailParams = {
            billableCbm: lclPack.billableCbm.toFixed(2),
            lclRate: String(lclRate),
            handling: lclPack.handling.toFixed(0),
            fuelPct: (num(portTariff.fuelSurchargePct, 0) * 100).toFixed(1),
            minBillableCbm: num(portTariff.minBillableCbm, 0) > 0 ? String(portTariff.minBillableCbm) : ''
        };
    } else {
        lclRow.details =
            totalCbm.toFixed(2) +
            ' CBM × $' +
            lclRate +
            '/CBM' +
            (num(portTariff.minBillableCbm, 0) > 0 ? ' (min ' + portTariff.minBillableCbm + ' m³)' : '');
    }

    var shippingOptions = [
        lclRow,
        {
            name: '20GP',
            cost: fclOneBox(gp20Freight),
            details: quantity >= product.setsPer20GP ? '1×20GP (overflow)' : '1×20GP (' + quantity + ' sets)'
        },
        {
            name: '40GP',
            cost: fclOneBox(gp40Freight),
            details: quantity >= product.setsPer40GP ? '1×40GP (overflow)' : '1×40GP (' + quantity + ' sets)'
        },
        {
            name: '40HQ',
            cost: fclOneBox(hq40Freight),
            details: quantity >= product.setsPer40HQ ? '1×40HQ (overflow)' : '1×40HQ (' + quantity + ' sets)'
        },
        {
            name: 'FCLCombo',
            cost: fclComboFreight,
            details:
                hq40Count +
                '×40HQ + ' +
                gp40Count +
                '×40GP + ' +
                gp20Count +
                '×20GP + LCL(' +
                lclCbm.toFixed(2) +
                'CBM)' +
                (num(portTariff.borderFeePerFclUsd, 0) > 0
                    ? ' + border $' + portTariff.borderFeePerFclUsd + '/box'
                    : '')
        }
    ];

    var displayOptions = [];
    if (lclRate > 0) {
        displayOptions.push(Object.assign({}, shippingOptions[0], { key: 'LCL' }));
    }
    if (gp20Freight > 0 && quantity <= product.setsPer20GP) {
        displayOptions.push(Object.assign({}, shippingOptions[1], { key: '20GP' }));
    }
    if (gp40Freight > 0 && quantity <= product.setsPer40GP) {
        displayOptions.push(Object.assign({}, shippingOptions[2], { key: '40GP' }));
    }
    if (hq40Freight > 0 && quantity <= product.setsPer40HQ) {
        displayOptions.push(Object.assign({}, shippingOptions[3], { key: '40HQ' }));
    }
    if (hq40Count > 0 || gp40Count > 0 || gp20Count > 0) {
        displayOptions.push(Object.assign({}, shippingOptions[4], { key: 'FCLCombo' }));
    }

    if (displayOptions.length === 0) {
        return null;
    }

    var bestShipping = displayOptions.reduce(function (min, opt) {
        return opt.cost < min.cost ? opt : min;
    }, displayOptions[0]);

    var countryRates = isRailwayMode ? INSURANCE_RATES['EUR'] : (INSURANCE_RATES[countryCode] || INSURANCE_RATES['USA']);
    var mainRate = selectedMainInsurance ? countryRates[selectedMainInsurance] : 0;

    var addonRateTotal = 0;
    selectedAddons.forEach(function (addon) {
        addonRateTotal += ADDON_RATES[addon] || 0;
    });
    customAddons.forEach(function (addon) {
        addonRateTotal += addon.rate;
    });

    var totalRate = mainRate + addonRateTotal;

    var bestFreight = bestShipping.cost;
    var cfr = fobTotal + bestFreight;

    var premiumRate = 1.1 * totalRate;
    var insurancePremium = 0;
    var cif = cfr;
    var insuranceAmount = 0;

    if (premiumRate >= 1) {
        insurancePremium = cfr * totalRate;
        cif = cfr + insurancePremium;
        insuranceAmount = cif * 1.1;
    } else {
        insurancePremium = (cfr * premiumRate) / (1 - premiumRate);
        cif = cfr + insurancePremium;
        insuranceAmount = cif * 1.1;
    }

    var insuranceComparisons = [];
    if (selectedMainInsurance) {
        var baseRate = countryRates[selectedMainInsurance];
        var warRate = ADDON_RATES.war;
        var strikeRate = ADDON_RATES.strike;

        function calculateCIF(rate) {
            var pRate = 1.1 * rate;
            if (pRate >= 1) {
                var premium = cfr * rate;
                var cifValue = cfr + premium;
                return { premium: premium, cif: cifValue };
            }
            var prem = (cfr * pRate) / (1 - pRate);
            var cifVal = cfr + prem;
            return { premium: prem, cif: cifVal };
        }

        var mainResult = calculateCIF(baseRate);
        insuranceComparisons.push({
            name: 'mainOnly',
            rate: baseRate,
            premium: mainResult.premium,
            cif: mainResult.cif
        });

        var warResult = calculateCIF(baseRate + warRate);
        insuranceComparisons.push({
            name: 'mainPlusWar',
            rate: baseRate + warRate,
            premium: warResult.premium,
            cif: warResult.cif
        });

        var warStrikeResult = calculateCIF(baseRate + warRate + strikeRate);
        insuranceComparisons.push({
            name: 'mainPlusWarStrike',
            rate: baseRate + warRate + strikeRate,
            premium: warStrikeResult.premium,
            cif: warStrikeResult.cif
        });
    }

    var countryName = isRailwayMode ? RAILWAY_DATA[countryCode].name[currentLang] : PORT_DATA[countryCode].name[currentLang];

    return {
        quantity: quantity,
        countryCode: countryCode,
        portCode: portCode,
        countryName: countryName,
        portName: portData.name[currentLang],
        mainInsurance: selectedMainInsurance,
        addons: selectedAddons.slice(),
        fobTotal: fobTotal,
        totalCbm: totalCbm,
        insuranceAmount: insuranceAmount,
        totalRate: totalRate,
        insurancePremium: insurancePremium,
        bestFreight: bestFreight,
        cfr: cfr,
        cif: cif,
        displayOptions: displayOptions,
        bestShipping: bestShipping,
        insuranceComparisons: insuranceComparisons,
        currency: currentCurrency,
        exchangeRate: exchangeRate,
        timestamp: new Date().toISOString(),
        productUnitPrice: product.unitPrice,
        productCbmPerCarton: product.cbmPerCarton
    };
}
