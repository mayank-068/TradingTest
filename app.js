// AlphaTrader Lab - Strategy Engine & UI Controller

// Helper to get currency symbol based on active asset
function getCurrencySymbol() {
    let asset = state.settings.asset;
    if (asset === 'Bitcoin (BTC/USD)' || asset === 'Apple Inc. (AAPL)' || asset === 'Gold Spot (GOLD)' || asset === 'BTC/USD' || asset === 'AAPL' || asset === 'GOLD') {
        return '$';
    }
    return '₹';
}

// Parsed stock databases
let parsedNifty50 = [];
let parsedAllFNO = [];
const GLOBAL_ASSETS = [
    { name: "Nifty 50 Index (NIFTY50)", price: 22500, symbol: "NIFTY50" },
    { name: "Bitcoin (BTC/USD)", price: 48000, symbol: "BTC/USD" },
    { name: "Apple Inc. (AAPL)", price: 175, symbol: "AAPL" },
    { name: "Gold Spot (GOLD)", price: 2100, symbol: "GOLD" }
];

function parseCSV(csvText) {
    let lines = csvText.split('\n');
    let list = [];
    for (let i = 1; i < lines.length; i++) {
        let line = lines[i].trim();
        if (!line) continue;
        let parts = line.split('","');
        if (parts.length < 2) continue;
        let name = parts[0].replace(/^"/, '').trim();
        let priceStr = parts[1].replace(/"/g, '').replace(/,/g, '').trim();
        let price = parseFloat(priceStr);
        if (name && !isNaN(price)) {
            list.push({ name, price });
        }
    }
    return list;
}

function updateAssetDropdown() {
    let catSel = document.getElementById('asset-category-select');
    let assetSel = document.getElementById('asset-select');
    if (!catSel || !assetSel) return;
    
    let category = catSel.value;
    assetSel.innerHTML = '';
    
    let list = [];
    if (category === 'nifty50') {
        list = parsedNifty50;
    } else if (category === 'allfno') {
        // Remove any stock that already exists in the Nifty 50 list
        let niftyNames = new Set(parsedNifty50.map(s => s.name));
        list = parsedAllFNO.filter(s => !niftyNames.has(s.name));
    } else if (category === 'global') {
        list = GLOBAL_ASSETS;
    }
    
    list.forEach(item => {
        let opt = document.createElement('option');
        opt.value = item.name;
        let symbol = (category === 'global' && item.name !== 'Nifty 50 Index (NIFTY50)') ? '$' : '₹';
        opt.innerText = `${item.name} (${symbol}${item.price.toLocaleString()})`;
        assetSel.appendChild(opt);
    });
    
    if (list.length > 0) {
        state.settings.asset = list[0].name;
    }
}

// --- STATE MANAGEMENT ---
let state = {
    candles: [],
    indicators: {
        smaFast: [],
        smaSlow: [],
        bbUpper: [],
        bbMiddle: [],
        bbLower: [],
        rsi: []
    },
    portfolio: {
        capital: 10000,
        initialCapital: 10000,
        positionSize: 0, // Current holding in asset units
        positionType: null, // 'LONG', 'SHORT', or null
        entryPrice: 0,
        trades: [], // Array of completed/open trade objects
        equityCurve: [],
        drawdownCurve: []
    },
    settings: {
        mode: 'backtest', // 'backtest' or 'sandbox'
        asset: 'Eicher Motors',
        regime: 'bull',
        barsCount: 300,
        slippage: 0.05, // % slippage per trade
        fee: 0.1, // % commission fee per trade
        strategy: 'sma_cross',
        startingCapital: 10000,
        positionSizing: 100, // % of capital allocated per trade
        stopLoss: 0, // % stop loss (0 = disabled)
        takeProfit: 0, // % take profit (0 = disabled)
        // SMA specific settings
        smaFastPeriod: 20,
        smaSlowPeriod: 50,
        // RSI specific settings
        rsiPeriod: 14,
        rsiOversold: 30,
        rsiOverbought: 70,
        // BB specific settings
        bbPeriod: 20,
        bbStdDev: 2,
        // Custom Rule Builder settings
        customRules: {
            buy: { ind1: 'price', op: 'crossesBelow', ind2: 'bbLower' },
            sell: { ind1: 'price', op: 'crossesAbove', ind2: 'bbUpper' }
        }
    },
    sandbox: {
        currentIndex: 50, // Start sandbox with first 50 bars visible
        isPlaying: false,
        playIntervalId: null,
        speed: 1 // 1x, 2x, 5x, 10x
    },
    ui: {
        hoverIndex: null,
        visibleRange: { start: 0, end: 100 },
        equityChart: null,
        activeTab: 'log'
    }
};

// --- DATA GENERATOR ---
function generateMarketData(regime, numBars, assetName) {
    let price = 100;
    
    let found = GLOBAL_ASSETS.find(a => a.name === assetName || a.symbol === assetName);
    if (!found) found = parsedNifty50.find(s => s.name === assetName);
    if (!found) found = parsedAllFNO.find(s => s.name === assetName);
    
    if (found) {
        price = found.price;
    }

    let candles = [];
    let volatility = 0.01;
    let drift = 0;

    if (regime === 'bull') {
        drift = 0.0012;
        volatility = 0.008;
    } else if (regime === 'bear') {
        drift = -0.0014;
        volatility = 0.012;
    } else if (regime === 'ranging') {
        drift = 0;
        volatility = 0.005;
    } else if (regime === 'volatile') {
        drift = 0.0002;
        volatility = 0.024;
    } else if (regime === 'crash') {
        drift = 0.0008;
        volatility = 0.007;
    }

    // Indices are less volatile than individual stocks
    if (assetName.includes('NIFTY50') || assetName.includes('Nifty 50 Index')) {
        volatility *= 0.6;
    }

    let date = new Date();
    date.setDate(date.getDate() - numBars);

    for (let i = 0; i < numBars; i++) {
        let currentDrift = drift;
        let currentVol = volatility;

        if (regime === 'crash' && i === Math.floor(numBars * 0.55)) {
            currentDrift = -0.28; // 28% crash in one bar
            currentVol = 0.06;
        } else if (regime === 'crash' && i > Math.floor(numBars * 0.55) && i < Math.floor(numBars * 0.65)) {
            currentDrift = -0.004;
            currentVol = 0.035;
        } else if (regime === 'ranging') {
            // Mean reversion factor
            let targetPrice = 100;
            let foundTarget = GLOBAL_ASSETS.find(a => a.name === assetName || a.symbol === assetName);
            if (!foundTarget) foundTarget = parsedNifty50.find(s => s.name === assetName);
            if (!foundTarget) foundTarget = parsedAllFNO.find(s => s.name === assetName);
            
            if (foundTarget) {
                targetPrice = foundTarget.price;
            }
            
            currentDrift = (targetPrice - price) / targetPrice * 0.015;
        }

        let change = price * (currentDrift + (Math.random() - 0.5) * currentVol * 2);
        let open = price;
        let close = price + change;
        if (close <= 0.0001) close = 0.0001;

        let high = Math.max(open, close) + Math.random() * price * currentVol * 0.4;
        let low = Math.min(open, close) - Math.random() * price * currentVol * 0.4;
        if (low <= 0.0001) low = 0.0001;

        let volume = Math.floor(1000 + Math.random() * 9000);
        if (assetName === 'BTC/USD') volume *= 12;

        date.setDate(date.getDate() + 1);
        let dateStr = date.toISOString().split('T')[0];

        let digits = assetName === 'EUR/USD' ? 4 : 2;
        let candle = {
            time: dateStr,
            open: parseFloat(open.toFixed(digits)),
            high: parseFloat(high.toFixed(digits)),
            low: parseFloat(low.toFixed(digits)),
            close: parseFloat(close.toFixed(digits)),
            volume: volume
        };

        candles.push(candle);
        price = close;
    }
    return candles;
}

// --- INDICATOR FORMULAS ---
function calcSMA(prices, period) {
    let sma = [];
    for (let i = 0; i < prices.length; i++) {
        if (i < period - 1) {
            sma.push(null);
        } else {
            let sum = 0;
            for (let j = 0; j < period; j++) {
                sum += prices[i - j];
            }
            sma.push(parseFloat((sum / period).toFixed(4)));
        }
    }
    return sma;
}

function calcEMA(prices, period) {
    let ema = [];
    if (prices.length === 0) return ema;
    let k = 2 / (period + 1);
    
    let sum = 0;
    for (let i = 0; i < Math.min(period, prices.length); i++) {
        sum += prices[i];
    }
    let currentEma = sum / Math.min(period, prices.length);

    for (let i = 0; i < prices.length; i++) {
        if (i < period - 1) {
            ema.push(null);
        } else if (i === period - 1) {
            ema.push(parseFloat(currentEma.toFixed(4)));
        } else {
            currentEma = prices[i] * k + currentEma * (1 - k);
            ema.push(parseFloat(currentEma.toFixed(4)));
        }
    }
    return ema;
}

function calcRSI(prices, period) {
    let rsi = [];
    if (prices.length < period) {
        return new Array(prices.length).fill(null);
    }

    let gains = [];
    let losses = [];
    for (let i = 1; i < prices.length; i++) {
        let diff = prices[i] - prices[i - 1];
        gains.push(diff > 0 ? diff : 0);
        losses.push(diff < 0 ? -diff : 0);
    }

    let avgGain = 0;
    let avgLoss = 0;
    for (let i = 0; i < period; i++) {
        avgGain += gains[i];
        avgLoss += losses[i];
    }
    avgGain /= period;
    avgLoss /= period;

    for (let i = 0; i < period; i++) {
        rsi.push(null);
    }

    let initialRs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    rsi.push(parseFloat((100 - (100 / (1 + initialRs))).toFixed(2)));

    for (let i = period + 1; i < prices.length; i++) {
        let gain = gains[i - 1];
        let loss = losses[i - 1];

        avgGain = (avgGain * (period - 1) + gain) / period;
        avgLoss = (avgLoss * (period - 1) + loss) / period;

        let rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
        let rsiVal = 100 - (100 / (1 + rs));
        rsi.push(parseFloat(rsiVal.toFixed(2)));
    }
    return rsi;
}

function calcBollingerBands(prices, period, stdDevMult) {
    let middle = calcSMA(prices, period);
    let upper = [];
    let lower = [];

    for (let i = 0; i < prices.length; i++) {
        if (middle[i] === null) {
            upper.push(null);
            lower.push(null);
        } else {
            let variance = 0;
            for (let j = 0; j < period; j++) {
                variance += Math.pow(prices[i - j] - middle[i], 2);
            }
            let stdDev = Math.sqrt(variance / period);
            upper.push(parseFloat((middle[i] + stdDevMult * stdDev).toFixed(4)));
            lower.push(parseFloat((middle[i] - stdDevMult * stdDev).toFixed(4)));
        }
    }
    return { upper, middle, lower };
}

// Compute all indicators for active candles
function updateIndicators() {
    let prices = state.candles.map(c => c.close);
    
    state.indicators.smaFast = calcSMA(prices, state.settings.smaFastPeriod);
    state.indicators.smaSlow = calcSMA(prices, state.settings.smaSlowPeriod);
    state.indicators.rsi = calcRSI(prices, state.settings.rsiPeriod);
    
    let bb = calcBollingerBands(prices, state.settings.bbPeriod, state.settings.bbStdDev);
    state.indicators.bbUpper = bb.upper;
    state.indicators.bbMiddle = bb.middle;
    state.indicators.bbLower = bb.lower;
}

// --- STRATEGY SIGNAL LOGIC ---
function getIndicatorVal(indName, barIndex) {
    if (indName === 'price') return state.candles[barIndex].close;
    if (indName === 'smaFast') return state.indicators.smaFast[barIndex];
    if (indName === 'smaSlow') return state.indicators.smaSlow[barIndex];
    if (indName === 'rsi') return state.indicators.rsi[barIndex];
    if (indName === 'bbUpper') return state.indicators.bbUpper[barIndex];
    if (indName === 'bbLower') return state.indicators.bbLower[barIndex];
    return null;
}

function evaluateRuleCondition(rule, barIndex) {
    if (barIndex <= 1) return false;
    
    let val1 = getIndicatorVal(rule.ind1, barIndex);
    let val1Prev = getIndicatorVal(rule.ind1, barIndex - 1);
    
    // Parse target
    let val2;
    let val2Prev;
    if (isNaN(rule.ind2)) {
        val2 = getIndicatorVal(rule.ind2, barIndex);
        val2Prev = getIndicatorVal(rule.ind2, barIndex - 1);
    } else {
        val2 = parseFloat(rule.ind2);
        val2Prev = val2;
    }

    if (val1 === null || val2 === null || val1Prev === null || val2Prev === null) return false;

    if (rule.op === 'greaterThan') {
        return val1 > val2;
    } else if (rule.op === 'lessThan') {
        return val1 < val2;
    } else if (rule.op === 'crossesAbove') {
        return val1Prev <= val2Prev && val1 > val2;
    } else if (rule.op === 'crossesBelow') {
        return val1Prev >= val2Prev && val1 < val2;
    }
    return false;
}

function getStrategySignal(barIndex) {
    let strategy = state.settings.strategy;
    
    if (strategy === 'sma_cross') {
        let fast = state.indicators.smaFast;
        let slow = state.indicators.smaSlow;
        if (fast[barIndex] === null || slow[barIndex] === null || fast[barIndex - 1] === null || slow[barIndex - 1] === null) {
            return null;
        }
        
        // Buy when fast crosses above slow, Sell/Close when it crosses below
        if (fast[barIndex - 1] <= slow[barIndex - 1] && fast[barIndex] > slow[barIndex]) {
            return 'BUY';
        }
        if (fast[barIndex - 1] >= slow[barIndex - 1] && fast[barIndex] < slow[barIndex]) {
            return 'SELL';
        }
    } else if (strategy === 'rsi_reversion') {
        let rsi = state.indicators.rsi;
        if (rsi[barIndex] === null || rsi[barIndex - 1] === null) return null;
        
        // Buy if RSI crosses below oversold, Sell if it crosses above overbought
        if (rsi[barIndex - 1] >= state.settings.rsiOversold && rsi[barIndex] < state.settings.rsiOversold) {
            return 'BUY';
        }
        if (rsi[barIndex - 1] <= state.settings.rsiOverbought && rsi[barIndex] > state.settings.rsiOverbought) {
            return 'SELL';
        }
    } else if (strategy === 'bb_breakout') {
        let close = state.candles[barIndex].close;
        let closePrev = state.candles[barIndex - 1].close;
        let upper = state.indicators.bbUpper;
        let lower = state.indicators.bbLower;
        if (upper[barIndex] === null || lower[barIndex] === null) return null;
        
        // Buy when price breaks above upper band, sell when it breaks below lower
        if (closePrev <= upper[barIndex - 1] && close > upper[barIndex]) {
            return 'BUY';
        }
        if (closePrev >= lower[barIndex - 1] && close < lower[barIndex]) {
            return 'SELL';
        }
    } else if (strategy === 'custom') {
        let buyTrig = evaluateRuleCondition(state.settings.customRules.buy, barIndex);
        let sellTrig = evaluateRuleCondition(state.settings.customRules.sell, barIndex);
        
        if (buyTrig && !sellTrig) return 'BUY';
        if (sellTrig && !buyTrig) return 'SELL';
    }
    
    return null;
}

// --- TRADING ENGINE ---
function initPortfolio(startingCapital) {
    state.portfolio.capital = startingCapital;
    state.portfolio.initialCapital = startingCapital;
    state.portfolio.positionSize = 0;
    state.portfolio.positionType = null;
    state.portfolio.entryPrice = 0;
    state.portfolio.trades = [];
    state.portfolio.equityCurve = [];
    state.portfolio.drawdownCurve = [];
}

// Helper to calculate slippage and fees on executions
function calculateExecutionPrice(price, type) {
    let slippageAmount = price * (state.settings.slippage / 100);
    // Slippage hurts: pay more when buying, get less when selling
    return type === 'BUY' ? price + slippageAmount : price - slippageAmount;
}

function calculateCommissions(volumeUSD) {
    return volumeUSD * (state.settings.fee / 100);
}

// Open a position
function executeEntry(barIndex, type) {
    let candle = state.candles[barIndex];
    let price = calculateExecutionPrice(candle.close, 'BUY'); // Entering a trade (either Long or Short)
    
    // Position sizing
    let allocation = state.portfolio.capital * (state.settings.positionSizing / 100);
    if (allocation <= 0) return;
    
    let commission = calculateCommissions(allocation);
    let netAllocation = allocation - commission;
    
    if (netAllocation <= 0) return;
    
    state.portfolio.capital -= allocation;
    state.portfolio.positionSize = netAllocation / price;
    state.portfolio.positionType = type; // 'LONG' or 'SHORT'
    state.portfolio.entryPrice = price;
    
    state.portfolio.trades.push({
        id: state.portfolio.trades.length + 1,
        entryIndex: barIndex,
        entryTime: candle.time,
        entryPrice: price,
        type: type,
        size: state.portfolio.positionSize,
        exitIndex: null,
        exitTime: null,
        exitPrice: null,
        profit: null,
        profitPercent: null,
        status: 'OPEN',
        commission: commission
    });
}

// Close current position
function executeExit(barIndex, exitPriceOverride = null, reason = 'SIGNAL') {
    if (state.portfolio.positionType === null) return;
    
    let openTrade = state.portfolio.trades.find(t => t.status === 'OPEN');
    if (!openTrade) return;

    let candle = state.candles[barIndex];
    let marketPrice = exitPriceOverride !== null ? exitPriceOverride : candle.close;
    // Exit price execution (selling if LONG, buying back if SHORT)
    let executionType = state.portfolio.positionType === 'LONG' ? 'SELL' : 'BUY';
    let price = calculateExecutionPrice(marketPrice, executionType);
    
    let grossValue;
    let profit = 0;
    
    if (state.portfolio.positionType === 'LONG') {
        grossValue = state.portfolio.positionSize * price;
        profit = grossValue - (state.portfolio.positionSize * state.portfolio.entryPrice);
    } else { // SHORT
        // Short profits when price goes down: EntryPrice - ExitPrice
        let costBasis = state.portfolio.positionSize * state.portfolio.entryPrice;
        let liability = state.portfolio.positionSize * price;
        profit = costBasis - liability;
        grossValue = costBasis + profit;
    }
    
    let exitCommission = calculateCommissions(grossValue);
    let netPayout = grossValue - exitCommission;
    let totalCommissions = openTrade.commission + exitCommission;
    
    let finalProfit = profit - totalCommissions;
    let profitPercent = (finalProfit / (state.portfolio.positionSize * state.portfolio.entryPrice)) * 100;
    
    state.portfolio.capital += netPayout;
    
    // Update trade record
    openTrade.exitIndex = barIndex;
    openTrade.exitTime = candle.time;
    openTrade.exitPrice = price;
    openTrade.profit = parseFloat(finalProfit.toFixed(2));
    openTrade.profitPercent = parseFloat(profitPercent.toFixed(2));
    openTrade.commission = parseFloat(totalCommissions.toFixed(2));
    openTrade.status = 'CLOSED';
    openTrade.exitReason = reason;

    // Reset portfolio flags
    state.portfolio.positionSize = 0;
    state.portfolio.positionType = null;
    state.portfolio.entryPrice = 0;
}

// Check Stop Loss & Take Profit limits
function checkStopLossTakeProfit(barIndex) {
    if (state.portfolio.positionType === null) return;
    
    let candle = state.candles[barIndex];
    let entry = state.portfolio.entryPrice;
    let slPercent = state.settings.stopLoss;
    let tpPercent = state.settings.takeProfit;
    
    if (state.portfolio.positionType === 'LONG') {
        // Stop Loss Long
        if (slPercent > 0) {
            let slPrice = entry * (1 - slPercent / 100);
            if (candle.low <= slPrice) {
                // Exit at SL price (or open if opened below SL)
                let actualExit = Math.min(candle.open, slPrice);
                executeExit(barIndex, actualExit, 'STOP LOSS');
                return;
            }
        }
        // Take Profit Long
        if (tpPercent > 0) {
            let tpPrice = entry * (1 + tpPercent / 100);
            if (candle.high >= tpPrice) {
                let actualExit = Math.max(candle.open, tpPrice);
                executeExit(barIndex, actualExit, 'TAKE PROFIT');
                return;
            }
        }
    } else if (state.portfolio.positionType === 'SHORT') {
        // Stop Loss Short
        if (slPercent > 0) {
            let slPrice = entry * (1 + slPercent / 100);
            if (candle.high >= slPrice) {
                let actualExit = Math.max(candle.open, slPrice);
                executeExit(barIndex, actualExit, 'STOP LOSS');
                return;
            }
        }
        // Take Profit Short
        if (tpPercent > 0) {
            let tpPrice = entry * (1 - tpPercent / 100);
            if (candle.low <= tpPrice) {
                let actualExit = Math.min(candle.open, tpPrice);
                executeExit(barIndex, actualExit, 'TAKE PROFIT');
                return;
            }
        }
    }
}

// Calculate current portfolio equity
function getPortfolioEquity(price) {
    if (state.portfolio.positionType === null) {
        return state.portfolio.capital;
    }
    
    if (state.portfolio.positionType === 'LONG') {
        return state.portfolio.capital + (state.portfolio.positionSize * price);
    } else { // SHORT
        let costBasis = state.portfolio.positionSize * state.portfolio.entryPrice;
        let liability = state.portfolio.positionSize * price;
        let unrealizedProfit = costBasis - liability;
        return state.portfolio.capital + costBasis + unrealizedProfit;
    }
}

// Run full backtest loop
function runBacktest() {
    initPortfolio(state.settings.startingCapital);
    let numBars = state.candles.length;
    
    for (let i = 0; i < numBars; i++) {
        let candle = state.candles[i];
        
        // 1. Check SL/TP first if in trade
        checkStopLossTakeProfit(i);
        
        // 2. Evaluate indicators & strategy signals (only if position hasn't just closed on SL/TP)
        if (state.portfolio.positionType === null) {
            let signal = getStrategySignal(i);
            if (signal === 'BUY') {
                executeEntry(i, 'LONG');
            } else if (signal === 'SELL' && state.settings.strategy === 'custom') {
                // For custom rule builder, sell signal enters short
                executeEntry(i, 'SHORT');
            }
        } else {
            let signal = getStrategySignal(i);
            // Close if opposite signal triggers
            if (state.portfolio.positionType === 'LONG' && signal === 'SELL') {
                executeExit(i, null, 'SIGNAL');
            } else if (state.portfolio.positionType === 'SHORT' && signal === 'BUY') {
                executeExit(i, null, 'SIGNAL');
            }
        }
        
        // 3. Track equity
        let currentEquity = getPortfolioEquity(candle.close);
        state.portfolio.equityCurve.push(parseFloat(currentEquity.toFixed(2)));
    }
    
    // Close any open positions at the end of the data
    if (state.portfolio.positionType !== null) {
        executeExit(numBars - 1, null, 'END OF DATA');
    }
    
    calculateDrawdowns();
    updateMetricsDashboard();
    updateTradeLogTable();
    renderEquityCurveChart();
    resetChartZoom();
}

// Drawdowns calculation
function calculateDrawdowns() {
    let peak = state.portfolio.initialCapital;
    state.portfolio.drawdownCurve = [];
    
    for (let i = 0; i < state.portfolio.equityCurve.length; i++) {
        let val = state.portfolio.equityCurve[i];
        if (val > peak) {
            peak = val;
        }
        let dd = peak === 0 ? 0 : ((peak - val) / peak) * 100;
        state.portfolio.drawdownCurve.push(parseFloat(dd.toFixed(2)));
    }
}

// --- METRICS COMPUTATION ---
function calculateMetrics() {
    let trades = state.portfolio.trades;
    let equity = state.portfolio.equityCurve;
    let initial = state.portfolio.initialCapital;
    let final = equity.length > 0 ? equity[equity.length - 1] : initial;
    
    let netProfit = final - initial;
    let returnPercent = (netProfit / initial) * 100;
    
    let maxDrawdown = 0;
    if (state.portfolio.drawdownCurve.length > 0) {
        maxDrawdown = Math.max(...state.portfolio.drawdownCurve);
    }
    
    let totalTrades = trades.length;
    let winningTrades = trades.filter(t => t.profit > 0).length;
    let winRate = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;
    
    let totalGains = trades.filter(t => t.profit > 0).reduce((sum, t) => sum + t.profit, 0);
    let totalLosses = Math.abs(trades.filter(t => t.profit < 0).reduce((sum, t) => sum + t.profit, 0));
    let profitFactor = totalLosses > 0 ? totalGains / totalLosses : (totalGains > 0 ? Infinity : 0);
    
    // Sharpe Ratio based on daily returns
    let returns = [];
    for (let i = 1; i < equity.length; i++) {
        let r = (equity[i] - equity[i - 1]) / equity[i - 1];
        returns.push(r);
    }
    
    let sharpeRatio = 0;
    if (returns.length > 1) {
        let avg = returns.reduce((sum, val) => sum + val, 0) / returns.length;
        let variance = returns.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / (returns.length - 1);
        let stdDev = Math.sqrt(variance);
        
        // Annualize (assuming 252 trading days)
        if (stdDev > 0) {
            sharpeRatio = (avg / stdDev) * Math.sqrt(252);
        }
    }
    
    return {
        netProfit,
        returnPercent,
        maxDrawdown,
        totalTrades,
        winRate,
        profitFactor,
        sharpeRatio,
        finalEquity: final
    };
}

// Update the UI metrics dashboard widgets
function updateMetricsDashboard() {
    let metrics = calculateMetrics();
    
    let netProfitEl = document.getElementById('metric-net-profit');
    let returnEl = document.getElementById('metric-return');
    let winRateEl = document.getElementById('metric-win-rate');
    let drawdownEl = document.getElementById('metric-drawdown');
    let sharpeEl = document.getElementById('metric-sharpe');
    
    if (netProfitEl) {
        let sign = metrics.netProfit >= 0 ? '+' : '';
        let prefix = getCurrencySymbol();
        netProfitEl.innerHTML = `${sign}${prefix}${metrics.netProfit.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
        
        let card = netProfitEl.closest('.metric-card');
        card.className = 'metric-card ' + (metrics.netProfit > 0 ? 'positive' : (metrics.netProfit < 0 ? 'negative' : 'neutral'));
    }
    
    if (returnEl) {
        let sign = metrics.returnPercent >= 0 ? '+' : '';
        returnEl.innerHTML = `${sign}${metrics.returnPercent.toFixed(2)}%`;
        returnEl.className = 'metric-value ' + (metrics.returnPercent >= 0 ? 'metric-change up' : 'metric-change down');
    }
    
    if (winRateEl) {
        winRateEl.innerHTML = `${metrics.winRate.toFixed(1)}%`;
        let card = winRateEl.closest('.metric-card');
        card.className = 'metric-card ' + (metrics.winRate >= 50 ? 'positive' : (metrics.winRate > 0 ? 'negative' : 'neutral'));
        
        let subtext = document.getElementById('metric-trades-count');
        if (subtext) {
            subtext.innerHTML = `${metrics.totalTrades} total trades | Profit Factor: ${metrics.profitFactor === Infinity ? '∞' : metrics.profitFactor.toFixed(2)}`;
        }
    }
    
    if (drawdownEl) {
        drawdownEl.innerHTML = `${metrics.maxDrawdown.toFixed(2)}%`;
        let card = drawdownEl.closest('.metric-card');
        card.className = 'metric-card ' + (metrics.maxDrawdown > 15 ? 'negative' : (metrics.maxDrawdown > 0 ? 'positive' : 'neutral'));
    }
    
    if (sharpeEl) {
        sharpeEl.innerHTML = metrics.sharpeRatio.toFixed(2);
        let card = sharpeEl.closest('.metric-card');
        card.className = 'metric-card ' + (metrics.sharpeRatio >= 1.5 ? 'positive' : (metrics.sharpeRatio > 0 ? 'neutral' : 'negative'));
    }
}

// Populates the HTML Table with executed trades
function updateTradeLogTable() {
    let tbody = document.querySelector('#trade-log-table tbody');
    let emptyEl = document.getElementById('empty-log-state');
    
    if (!tbody) return;
    
    tbody.innerHTML = '';
    let trades = state.portfolio.trades;
    
    if (trades.length === 0) {
        if (emptyEl) emptyEl.style.display = 'flex';
        return;
    }
    
    if (emptyEl) emptyEl.style.display = 'none';
    
    // Render in reverse chronological order (latest trades on top)
    let sortedTrades = [...trades].reverse();
    
    sortedTrades.forEach(t => {
        let tr = document.createElement('tr');
        
        let profitClass = t.profit > 0 ? 'badge badge-success' : (t.profit < 0 ? 'badge badge-danger' : 'badge');
        let profitSign = t.profit > 0 ? '+' : '';
        let prefix = getCurrencySymbol();
        let profitVal = t.profit !== null ? `${profitSign}${prefix}${t.profit.toLocaleString()} (${profitSign}${t.profitPercent}%)` : '-';
        
        let assetDigits = state.settings.asset === 'EUR/USD' ? 4 : 2;
        let entryPriceStr = t.entryPrice.toFixed(assetDigits);
        let exitPriceStr = t.exitPrice ? t.exitPrice.toFixed(assetDigits) : '-';
        
        tr.innerHTML = `
            <td class="td-mono">${t.id}</td>
            <td class="td-mono">${t.entryTime}</td>
            <td><span class="badge ${t.type === 'LONG' ? 'badge-info' : 'badge-danger'}">${t.type}</span></td>
            <td class="td-mono">${entryPriceStr}</td>
            <td class="td-mono">${t.exitTime || '-'}</td>
            <td class="td-mono">${exitPriceStr}</td>
            <td><span class="${profitClass}">${profitVal}</span></td>
            <td><span class="badge ${t.status === 'OPEN' ? 'badge-info' : 'badge-success'}">${t.status}</span></td>
            <td style="color: var(--color-text-secondary); font-size: 0.75rem">${t.exitReason || '-'}</td>
        `;
        tbody.appendChild(tr);
    });
}

// --- CUSTOM INTERACTIVE CHART ---
let canvas = document.getElementById('priceChart');
let ctx = canvas ? canvas.getContext('2d') : null;

// Scale canvas for high DPI displays
function resizeCanvas() {
    if (!canvas) return;
    let rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width * window.devicePixelRatio;
    canvas.height = rect.height * window.devicePixelRatio;
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    renderPriceChart();
}

window.addEventListener('resize', resizeCanvas);

function resetChartZoom() {
    state.ui.visibleRange.start = 0;
    state.ui.visibleRange.end = state.candles.length - 1;
    
    // Set slider range limits
    let slider = document.getElementById('chart-scroll-slider');
    if (slider) {
        slider.min = 0;
        slider.max = state.candles.length - 10;
        slider.value = 0;
    }
    
    renderPriceChart();
}

function handleChartScroll(offset) {
    let width = state.ui.visibleRange.end - state.ui.visibleRange.start;
    let newStart = Math.max(0, Math.min(state.candles.length - width - 1, offset));
    state.ui.visibleRange.start = newStart;
    state.ui.visibleRange.end = newStart + width;
    renderPriceChart();
}

function handleChartZoom(zoomIn) {
    let currentStart = state.ui.visibleRange.start;
    let currentEnd = state.ui.visibleRange.end;
    let width = currentEnd - currentStart;
    
    let change = Math.floor(width * 0.15);
    if (change < 2) change = 2;
    
    if (zoomIn) {
        if (width > 12) { // Minimum 12 candles visible
            state.ui.visibleRange.start = currentStart + change;
            state.ui.visibleRange.end = currentEnd - change;
        }
    } else {
        state.ui.visibleRange.start = Math.max(0, currentStart - change);
        state.ui.visibleRange.end = Math.min(state.candles.length - 1, currentEnd + change);
    }
    
    // Update scrollbar slider max value
    let slider = document.getElementById('chart-scroll-slider');
    if (slider) {
        let newWidth = state.ui.visibleRange.end - state.ui.visibleRange.start;
        slider.max = state.candles.length - newWidth;
        slider.value = state.ui.visibleRange.start;
    }
    
    renderPriceChart();
}

// Drawing core canvas
function renderPriceChart() {
    if (!canvas || !ctx) return;
    
    let w = canvas.width / window.devicePixelRatio;
    let h = canvas.height / window.devicePixelRatio;
    
    // Clear canvas
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    
    let candles = state.candles;
    if (candles.length === 0) return;
    
    let start = state.ui.visibleRange.start;
    let end = state.ui.visibleRange.end;
    
    // Draw Axis Backgrounds
    let rightMargin = 70;
    let bottomMargin = 25;
    let chartW = w - rightMargin;
    let chartH = h - bottomMargin;
    
    // Sub-chart split for RSI if active
    let drawRSI = state.settings.strategy === 'rsi_reversion' || state.settings.strategy === 'custom';
    let priceChartH = drawRSI ? chartH * 0.72 : chartH;
    let rsiChartH = drawRSI ? chartH * 0.22 : 0;
    let rsiChartY = drawRSI ? chartH * 0.78 : 0;
    
    // Find price min/max in range
    let minP = Infinity;
    let maxP = -Infinity;
    for (let i = start; i <= end; i++) {
        if (!candles[i]) continue;
        minP = Math.min(minP, candles[i].low);
        maxP = Math.max(maxP, candles[i].high);
        
        // Include indicator points to keep them within frame
        if (state.settings.strategy === 'sma_cross') {
            if (state.indicators.smaFast[i]) {
                minP = Math.min(minP, state.indicators.smaFast[i]);
                maxP = Math.max(maxP, state.indicators.smaFast[i]);
            }
            if (state.indicators.smaSlow[i]) {
                minP = Math.min(minP, state.indicators.smaSlow[i]);
                maxP = Math.max(maxP, state.indicators.smaSlow[i]);
            }
        }
        if (state.settings.strategy === 'bb_breakout') {
            if (state.indicators.bbUpper[i]) {
                minP = Math.min(minP, state.indicators.bbLower[i]);
                maxP = Math.max(maxP, state.indicators.bbUpper[i]);
            }
        }
    }
    
    // Cushion range
    let pRange = maxP - minP;
    minP -= pRange * 0.06;
    maxP += pRange * 0.06;
    if (minP < 0) minP = 0;
    
    let totalVisible = end - start + 1;
    let barW = chartW / totalVisible;
    let spacing = barW * 0.2;
    if (spacing < 1) spacing = 1;
    
    // Draw Grid Lines (Horizontal & Vertical)
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.06)';
    ctx.lineWidth = 1;
    
    // Horizontal price grid
    let gridCount = 5;
    for (let i = 0; i <= gridCount; i++) {
        let y = priceChartH * 0.05 + (priceChartH * 0.9 / gridCount) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(chartW, y);
        ctx.stroke();
        
        // Draw price label
        let priceVal = maxP - (i / gridCount) * (maxP - minP);
        ctx.fillStyle = '#6b7280';
        ctx.font = '10px JetBrains Mono';
        ctx.textAlign = 'left';
        let assetDigits = state.settings.asset === 'EUR/USD' ? 4 : 1;
        ctx.fillText(priceVal.toFixed(assetDigits), chartW + 6, y + 3);
    }
    
    // Vertical grid + Dates
    let dateInterval = Math.max(1, Math.floor(totalVisible / 5));
    for (let i = start; i <= end; i++) {
        if ((i - start) % dateInterval === 0) {
            let x = (i - start) * barW + barW / 2;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, chartH);
            ctx.stroke();
            
            // Draw date label
            ctx.fillStyle = '#6b7280';
            ctx.font = '10px var(--font-sans)';
            ctx.textAlign = 'center';
            if (candles[i]) {
                ctx.fillText(candles[i].time.substring(5), x, chartH + 18);
            }
        }
    }
    
    // Draw Bollinger Bands Area background (if enabled)
    if (state.settings.strategy === 'bb_breakout' && state.indicators.bbUpper.length > 0) {
        ctx.fillStyle = 'rgba(6, 182, 212, 0.03)';
        ctx.beginPath();
        let first = true;
        for (let i = start; i <= end; i++) {
            if (state.indicators.bbUpper[i] === null) continue;
            let x = (i - start) * barW + barW / 2;
            let y = priceChartH - ((state.indicators.bbUpper[i] - minP) / (maxP - minP)) * priceChartH;
            if (first) {
                ctx.moveTo(x, y);
                first = false;
            } else {
                ctx.lineTo(x, y);
            }
        }
        for (let i = end; i >= start; i--) {
            if (state.indicators.bbLower[i] === null) continue;
            let x = (i - start) * barW + barW / 2;
            let y = priceChartH - ((state.indicators.bbLower[i] - minP) / (maxP - minP)) * priceChartH;
            ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        
        // Draw Bollinger Bands Lines
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(6, 182, 212, 0.25)';
        ctx.beginPath();
        for (let i = start; i <= end; i++) {
            if (state.indicators.bbUpper[i] === null) continue;
            let x = (i - start) * barW + barW / 2;
            let y = priceChartH - ((state.indicators.bbUpper[i] - minP) / (maxP - minP)) * priceChartH;
            if (i === start) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        
        ctx.beginPath();
        for (let i = start; i <= end; i++) {
            if (state.indicators.bbLower[i] === null) continue;
            let x = (i - start) * barW + barW / 2;
            let y = priceChartH - ((state.indicators.bbLower[i] - minP) / (maxP - minP)) * priceChartH;
            if (i === start) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        
        ctx.strokeStyle = 'rgba(6, 182, 212, 0.1)';
        ctx.beginPath();
        for (let i = start; i <= end; i++) {
            if (state.indicators.bbMiddle[i] === null) continue;
            let x = (i - start) * barW + barW / 2;
            let y = priceChartH - ((state.indicators.bbMiddle[i] - minP) / (maxP - minP)) * priceChartH;
            if (i === start) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }
    
    // Draw SMA Fast/Slow Lines
    if (state.settings.strategy === 'sma_cross' && state.indicators.smaFast.length > 0) {
        ctx.lineWidth = 1.5;
        // Fast SMA (Indigo)
        ctx.strokeStyle = '#8b5cf6';
        ctx.beginPath();
        for (let i = start; i <= end; i++) {
            if (state.indicators.smaFast[i] === null) continue;
            let x = (i - start) * barW + barW / 2;
            let y = priceChartH - ((state.indicators.smaFast[i] - minP) / (maxP - minP)) * priceChartH;
            if (i === start || state.indicators.smaFast[i - 1] === null) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Slow SMA (Gold)
        ctx.strokeStyle = '#f59e0b';
        ctx.beginPath();
        for (let i = start; i <= end; i++) {
            if (state.indicators.smaSlow[i] === null) continue;
            let x = (i - start) * barW + barW / 2;
            let y = priceChartH - ((state.indicators.smaSlow[i] - minP) / (maxP - minP)) * priceChartH;
            if (i === start || state.indicators.smaSlow[i - 1] === null) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }

    // Draw Candlesticks
    for (let i = start; i <= end; i++) {
        let c = candles[i];
        if (!c) continue;
        
        let x = (i - start) * barW;
        let cCenter = x + barW / 2;
        
        let yOpen = priceChartH - ((c.open - minP) / (maxP - minP)) * priceChartH;
        let yClose = priceChartH - ((c.close - minP) / (maxP - minP)) * priceChartH;
        let yHigh = priceChartH - ((c.high - minP) / (maxP - minP)) * priceChartH;
        let yLow = priceChartH - ((c.low - minP) / (maxP - minP)) * priceChartH;
        
        let isGreen = c.close >= c.open;
        let cColor = isGreen ? '#10b981' : '#f43f5e';
        
        ctx.strokeStyle = cColor;
        ctx.fillStyle = cColor;
        ctx.lineWidth = Math.max(1, barW * 0.08);
        
        // Draw wick
        ctx.beginPath();
        ctx.moveTo(cCenter, yHigh);
        ctx.lineTo(cCenter, yLow);
        ctx.stroke();
        
        // Draw body
        let bodyH = Math.abs(yClose - yOpen);
        if (bodyH < 1) bodyH = 1; // force minimal visibility
        ctx.fillRect(x + spacing, Math.min(yOpen, yClose), barW - spacing * 2, bodyH);
    }
    
    // Draw Trade Marks (Buy / Sell execution points)
    state.portfolio.trades.forEach(t => {
        // Entry marker
        if (t.entryIndex >= start && t.entryIndex <= end) {
            let x = (t.entryIndex - start) * barW + barW / 2;
            let candle = candles[t.entryIndex];
            
            if (t.type === 'LONG') {
                let y = priceChartH - ((candle.low - minP) / (maxP - minP)) * priceChartH + 12;
                drawExecutionBadge(x, y, 'B', '#10b981');
            } else {
                let y = priceChartH - ((candle.high - minP) / (maxP - minP)) * priceChartH - 12;
                drawExecutionBadge(x, y, 'S', '#f43f5e');
            }
        }
        
        // Exit marker
        if (t.exitIndex !== null && t.exitIndex >= start && t.exitIndex <= end) {
            let x = (t.exitIndex - start) * barW + barW / 2;
            let candle = candles[t.exitIndex];
            
            // Sell close for LONG, Buy close for SHORT
            if (t.type === 'LONG') {
                let y = priceChartH - ((candle.high - minP) / (maxP - minP)) * priceChartH - 12;
                drawExecutionBadge(x, y, 'X', '#8b5cf6');
            } else {
                let y = priceChartH - ((candle.low - minP) / (maxP - minP)) * priceChartH + 12;
                drawExecutionBadge(x, y, 'X', '#8b5cf6');
            }
        }
    });

    // Draw Sub-chart RSI
    if (drawRSI && state.indicators.rsi.length > 0) {
        // Boundary dividers
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, rsiChartY);
        ctx.lineTo(chartW, rsiChartY);
        ctx.stroke();
        
        // Oversold (30) / Overbought (70) levels
        let rsiY70 = rsiChartY + rsiChartH * 0.3; // 70% level
        let rsiY30 = rsiChartY + rsiChartH * 0.7; // 30% level
        
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.15)'; // Muted red band upper
        ctx.beginPath();
        ctx.moveTo(0, rsiY70);
        ctx.lineTo(chartW, rsiY70);
        ctx.stroke();
        
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.15)'; // Muted green band lower
        ctx.beginPath();
        ctx.moveTo(0, rsiY30);
        ctx.lineTo(chartW, rsiY30);
        ctx.stroke();
        
        // Label boundaries
        ctx.fillStyle = '#4b5563';
        ctx.font = '9px JetBrains Mono';
        ctx.fillText('70', chartW + 6, rsiY70 + 3);
        ctx.fillText('30', chartW + 6, rsiY30 + 3);
        ctx.fillText('RSI', chartW + 6, rsiChartY + 12);
        
        // Draw RSI Curve (Cyan/Teal)
        ctx.strokeStyle = '#06b6d4';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        let rsiStarted = false;
        for (let i = start; i <= end; i++) {
            let rsiVal = state.indicators.rsi[i];
            if (rsiVal === null) continue;
            
            let x = (i - start) * barW + barW / 2;
            // Map RSI 0-100 to rsiChartH
            let y = rsiChartY + rsiChartH - (rsiVal / 100) * rsiChartH;
            
            if (!rsiStarted) {
                ctx.moveTo(x, y);
                rsiStarted = true;
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.stroke();
    }
    
    // Draw Sandbox Current Cursor vertical marker (in Sandbox mode)
    if (state.settings.mode === 'sandbox') {
        let cur = state.sandbox.currentIndex;
        if (cur >= start && cur <= end) {
            let x = (cur - start) * barW + barW / 2;
            ctx.strokeStyle = 'rgba(6, 182, 212, 0.5)';
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, chartH);
            ctx.stroke();
            ctx.setLineDash([]); // Reset
        }
    }
    
    // Draw Hover Crosshairs & Values
    if (state.ui.hoverIndex !== null && state.ui.hoverIndex >= start && state.ui.hoverIndex <= end) {
        let hoverX = (state.ui.hoverIndex - start) * barW + barW / 2;
        
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        
        // Vertical crosshair
        ctx.beginPath();
        ctx.moveTo(hoverX, 0);
        ctx.lineTo(hoverX, chartH);
        ctx.stroke();
        
        // Horizontal crosshair on active cursor Y position
        if (state.ui.hoverY !== undefined && state.ui.hoverY < priceChartH) {
            ctx.beginPath();
            ctx.moveTo(0, state.ui.hoverY);
            ctx.lineTo(chartW, state.ui.hoverY);
            ctx.stroke();
            
            // Draw crosshair price bubble
            let crosshairPrice = maxP - (state.ui.hoverY / priceChartH) * (maxP - minP);
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(chartW + 2, state.ui.hoverY - 8, 65, 16);
            ctx.strokeStyle = '#475569';
            ctx.strokeRect(chartW + 2, state.ui.hoverY - 8, 65, 16);
            
            ctx.fillStyle = '#fff';
            ctx.font = '9px JetBrains Mono';
            ctx.textAlign = 'left';
            ctx.fillText(crosshairPrice.toFixed(state.settings.asset === 'EUR/USD' ? 4 : 2), chartW + 6, state.ui.hoverY + 4);
        }
        ctx.setLineDash([]); // Reset
    }
}

function drawExecutionBadge(x, y, txt, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, 2 * Math.PI);
    ctx.fill();
    
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 8px var(--font-sans)';
    ctx.textAlign = 'center';
    ctx.fillText(txt, x, y + 3);
}

// Chart Hover handlers
function initChartEvents() {
    if (!canvas) return;
    
    canvas.addEventListener('mousemove', e => {
        let rect = canvas.getBoundingClientRect();
        let mouseX = e.clientX - rect.left;
        let mouseY = e.clientY - rect.top;
        
        let start = state.ui.visibleRange.start;
        let end = state.ui.visibleRange.end;
        let rightMargin = 70;
        let bottomMargin = 25;
        let chartW = rect.width - rightMargin;
        let chartH = rect.height - bottomMargin;
        
        if (mouseX < 0 || mouseX > chartW || mouseY < 0 || mouseY > chartH) {
            state.ui.hoverIndex = null;
            document.getElementById('chart-tooltip').style.display = 'none';
            renderPriceChart();
            return;
        }
        
        let totalVisible = end - start + 1;
        let barW = chartW / totalVisible;
        let idx = start + Math.floor(mouseX / barW);
        idx = Math.max(start, Math.min(end, idx));
        
        state.ui.hoverIndex = idx;
        state.ui.hoverY = mouseY;
        
        renderPriceChart();
        
        // Show tooltip details
        showTooltip(idx, e.clientX, rect.top + window.scrollY + 20);
    });
    
    canvas.addEventListener('mouseleave', () => {
        state.ui.hoverIndex = null;
        document.getElementById('chart-tooltip').style.display = 'none';
        renderPriceChart();
    });
}

function showTooltip(idx, screenX, screenY) {
    let tooltip = document.getElementById('chart-tooltip');
    let candle = state.candles[idx];
    if (!candle || !tooltip) return;
    
    let digits = state.settings.asset === 'EUR/USD' ? 4 : 2;
    let detailsHtml = `
        <div class="tooltip-line"><span class="tooltip-label">Date:</span><span class="tooltip-value">${candle.time}</span></div>
        <div class="tooltip-line"><span class="tooltip-label">Open:</span><span class="tooltip-value">${candle.open.toFixed(digits)}</span></div>
        <div class="tooltip-line"><span class="tooltip-label">High:</span><span class="tooltip-value">${candle.high.toFixed(digits)}</span></div>
        <div class="tooltip-line"><span class="tooltip-label">Low:</span><span class="tooltip-value">${candle.low.toFixed(digits)}</span></div>
        <div class="tooltip-line"><span class="tooltip-label">Close:</span><span class="tooltip-value">${candle.close.toFixed(digits)}</span></div>
        <div class="tooltip-line"><span class="tooltip-label">Volume:</span><span class="tooltip-value">${candle.volume.toLocaleString()}</span></div>
    `;
    
    // Add indicators if calculated
    if (state.settings.strategy === 'sma_cross') {
        let fast = state.indicators.smaFast[idx];
        let slow = state.indicators.smaSlow[idx];
        if (fast) detailsHtml += `<div class="tooltip-line"><span class="tooltip-label" style="color:#8b5cf6">SMA Fast:</span><span class="tooltip-value">${fast.toFixed(2)}</span></div>`;
        if (slow) detailsHtml += `<div class="tooltip-line"><span class="tooltip-label" style="color:#f59e0b">SMA Slow:</span><span class="tooltip-value">${slow.toFixed(2)}</span></div>`;
    } else if (state.settings.strategy === 'rsi_reversion') {
        let rsi = state.indicators.rsi[idx];
        if (rsi) detailsHtml += `<div class="tooltip-line"><span class="tooltip-label" style="color:#06b6d4">RSI:</span><span class="tooltip-value">${rsi.toFixed(2)}</span></div>`;
    } else if (state.settings.strategy === 'bb_breakout') {
        let upper = state.indicators.bbUpper[idx];
        let lower = state.indicators.bbLower[idx];
        if (upper) detailsHtml += `<div class="tooltip-line"><span class="tooltip-label" style="color:#06b6d4">BB Upper:</span><span class="tooltip-value">${upper.toFixed(2)}</span></div>`;
        if (lower) detailsHtml += `<div class="tooltip-line"><span class="tooltip-label" style="color:#06b6d4">BB Lower:</span><span class="tooltip-value">${lower.toFixed(2)}</span></div>`;
    }
    
    tooltip.innerHTML = detailsHtml;
    tooltip.style.left = (screenX + 15) + 'px';
    tooltip.style.top = screenY + 'px';
    tooltip.style.display = 'block';
}

// --- EQUITY CURVE CHART (CHART.JS) ---
function renderEquityCurveChart() {
    let ctxEquity = document.getElementById('equityChart');
    if (!ctxEquity) return;
    
    if (state.ui.equityChart) {
        state.ui.equityChart.destroy();
    }
    
    let labels = state.candles.map(c => c.time);
    let data = state.portfolio.equityCurve;
    
    // Fallback if backtest hasn't run
    if (data.length === 0) {
        data = new Array(state.candles.length).fill(state.settings.startingCapital);
    }
    
    state.ui.equityChart = new Chart(ctxEquity, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Account Equity ($)',
                data: data,
                borderColor: '#4f46e5',
                borderWidth: 2,
                backgroundColor: 'rgba(79, 70, 229, 0.08)',
                fill: true,
                tension: 0.1,
                pointRadius: 0,
                pointHoverRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    mode: 'index',
                    intersect: false,
                    backgroundColor: 'rgba(255, 255, 255, 0.98)',
                    titleColor: '#64748b',
                    bodyColor: '#0f172a',
                    borderColor: '#cbd5e1',
                    borderWidth: 1,
                    titleFont: { family: 'Plus Jakarta Sans', size: 11 },
                    bodyFont: { family: 'JetBrains Mono', size: 12 },
                    callbacks: {
                        label: function(context) {
                            return ' Equity: ' + getCurrencySymbol() + context.parsed.y.toLocaleString(undefined, {minimumFractionDigits: 2});
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(15, 23, 42, 0.05)' },
                    ticks: { color: '#64748b', font: { size: 9 } }
                },
                y: {
                    grid: { color: 'rgba(15, 23, 42, 0.05)' },
                    ticks: {
                        color: '#64748b',
                        font: { family: 'JetBrains Mono', size: 10 },
                        callback: function(value) {
                            return getCurrencySymbol() + value.toLocaleString();
                        }
                    }
                }
            }
        }
    });
}

// --- SANDBOX SIMULATOR EXECUTION LOOP ---
function toggleSandboxPlay() {
    if (state.sandbox.isPlaying) {
        pauseSandbox();
    } else {
        playSandbox();
    }
}

function playSandbox() {
    if (state.sandbox.currentIndex >= state.candles.length - 1) {
        state.sandbox.currentIndex = 50; // Reset index to beginning
        initPortfolio(state.settings.startingCapital);
        updateTradeLogTable();
    }
    
    state.sandbox.isPlaying = true;
    let btn = document.getElementById('sim-play-btn');
    if (btn) btn.innerHTML = '<i data-lucide="pause"></i>';
    lucide.createIcons();
    
    // Set timer based on speed multiplier
    let baseTime = 1000; // 1 second per tick
    let interval = baseTime / state.sandbox.speed;
    
    state.sandbox.playIntervalId = setInterval(stepSandboxForward, interval);
}

function pauseSandbox() {
    state.sandbox.isPlaying = false;
    let btn = document.getElementById('sim-play-btn');
    if (btn) btn.innerHTML = '<i data-lucide="play"></i>';
    lucide.createIcons();
    
    if (state.sandbox.playIntervalId) {
        clearInterval(state.sandbox.playIntervalId);
    }
}

function setSandboxSpeed(speedVal) {
    state.sandbox.speed = speedVal;
    
    // Update badge styling
    document.querySelectorAll('.sim-speed-badge').forEach(b => {
        let val = parseInt(b.innerText.replace('x', ''));
        if (val === speedVal) {
            b.style.borderColor = 'var(--color-info)';
            b.style.background = 'var(--color-info-bg)';
            b.style.color = 'var(--color-info)';
        } else {
            b.style.borderColor = 'transparent';
            b.style.background = '#f1f5f9';
            b.style.color = 'var(--color-text-secondary)';
        }
    });
    
    if (state.sandbox.isPlaying) {
        pauseSandbox();
        playSandbox();
    }
}

function stepSandboxForward() {
    let maxIdx = state.candles.length - 1;
    if (state.sandbox.currentIndex >= maxIdx) {
        pauseSandbox();
        // Auto exit final trade
        if (state.portfolio.positionType !== null) {
            executeExit(maxIdx, null, 'END OF SANDBOX');
        }
        calculateDrawdowns();
        updateMetricsDashboard();
        updateTradeLogTable();
        renderEquityCurveChart();
        return;
    }
    
    // Advance index
    state.sandbox.currentIndex++;
    let currentIdx = state.sandbox.currentIndex;
    let candle = state.candles[currentIdx];
    
    // 1. Process SL/TP levels
    checkStopLossTakeProfit(currentIdx);
    
    // 2. Evaluate auto strategy signals if enabled
    let autoStrategy = state.settings.strategy !== 'custom' || document.getElementById('custom-rules-auto').checked;
    if (autoStrategy) {
        let signal = getStrategySignal(currentIdx);
        if (state.portfolio.positionType === null) {
            if (signal === 'BUY') executeEntry(currentIdx, 'LONG');
            else if (signal === 'SELL' && state.settings.strategy === 'custom') executeEntry(currentIdx, 'SHORT');
        } else {
            if (state.portfolio.positionType === 'LONG' && signal === 'SELL') executeExit(currentIdx, null, 'SIGNAL');
            else if (state.portfolio.positionType === 'SHORT' && signal === 'BUY') executeExit(currentIdx, null, 'SIGNAL');
        }
    }
    
    // 3. Save equity checkpoint
    let currentEquity = getPortfolioEquity(candle.close);
    
    // Re-sync arrays
    state.portfolio.equityCurve[currentIdx] = parseFloat(currentEquity.toFixed(2));
    
    // Adjust visual window to follow cursor
    let start = state.ui.visibleRange.start;
    let end = state.ui.visibleRange.end;
    let width = end - start;
    
    if (currentIdx > end) {
        state.ui.visibleRange.start = currentIdx - width + 5;
        state.ui.visibleRange.end = currentIdx + 5;
    }
    
    // Refresh GUI
    calculateDrawdowns();
    updateMetricsDashboard();
    updateTradeLogTable();
    renderPriceChart();
    renderEquityCurveChart();
    updateSandboxControlButtons();
}

function handleManualSandboxTrade(type) {
    if (state.settings.mode !== 'sandbox') return;
    
    let idx = state.sandbox.currentIndex;
    if (type === 'BUY_LONG') {
        if (state.portfolio.positionType === 'SHORT') {
            executeExit(idx, null, 'MANUAL REVERSE');
        }
        executeEntry(idx, 'LONG');
    } else if (type === 'SELL_SHORT') {
        if (state.portfolio.positionType === 'LONG') {
            executeExit(idx, null, 'MANUAL REVERSE');
        }
        executeEntry(idx, 'SHORT');
    } else if (type === 'CLOSE') {
        executeExit(idx, null, 'MANUAL CLOSE');
    }
    
    // Re-draw
    let candle = state.candles[idx];
    let currentEquity = getPortfolioEquity(candle.close);
    state.portfolio.equityCurve[idx] = parseFloat(currentEquity.toFixed(2));
    
    calculateDrawdowns();
    updateMetricsDashboard();
    updateTradeLogTable();
    renderPriceChart();
    renderEquityCurveChart();
    updateSandboxControlButtons();
}

function updateSandboxControlButtons() {
    let buyBtn = document.getElementById('sandbox-buy-btn');
    let sellBtn = document.getElementById('sandbox-sell-btn');
    let closeBtn = document.getElementById('sandbox-close-btn');
    let statusDot = document.getElementById('sandbox-status-dot');
    let statusText = document.getElementById('sandbox-status-text');
    
    if (!buyBtn) return;
    
    if (state.settings.mode === 'sandbox') {
        buyBtn.disabled = false;
        sellBtn.disabled = false;
        closeBtn.disabled = state.portfolio.positionType === null;
        
        statusDot.className = 'sandbox-dot active';
        
        let digits = state.settings.asset === 'EUR/USD' ? 4 : 2;
        let curPrice = state.candles[state.sandbox.currentIndex].close.toFixed(digits);
        
        let prefix = getCurrencySymbol();
        if (state.portfolio.positionType === 'LONG') {
            statusText.innerHTML = `LONG position active at <strong>${prefix}${state.portfolio.entryPrice.toFixed(digits)}</strong> (Current: ${prefix}${curPrice})`;
        } else if (state.portfolio.positionType === 'SHORT') {
            statusText.innerHTML = `SHORT position active at <strong>${prefix}${state.portfolio.entryPrice.toFixed(digits)}</strong> (Current: ${prefix}${curPrice})`;
        } else {
            statusText.innerHTML = `Sandbox active. Current market price: <strong>${prefix}${curPrice}</strong>`;
        }
    } else {
        buyBtn.disabled = true;
        sellBtn.disabled = true;
        closeBtn.disabled = true;
        statusDot.className = 'sandbox-dot';
        statusText.innerHTML = 'Sandbox mode disabled. Select "Sandbox Trading" mode to trade manually.';
    }
}

// Switch between backtest mode and manual sandbox mode
function setSimMode(mode) {
    state.settings.mode = mode;
    pauseSandbox();
    
    let backtestBtn = document.getElementById('mode-backtest-btn');
    let sandboxBtn = document.getElementById('mode-sandbox-btn');
    let sandboxWidget = document.getElementById('sandbox-controls-widget');
    
    if (mode === 'sandbox') {
        backtestBtn.classList.remove('active');
        sandboxBtn.classList.add('active');
        sandboxBtn.classList.add('sandbox-mode-active');
        if (sandboxWidget) sandboxWidget.style.display = 'block';
        
        // Setup initial sandbox state
        state.sandbox.currentIndex = 50;
        state.ui.visibleRange.start = 0;
        state.ui.visibleRange.end = 65;
        
        initPortfolio(state.settings.startingCapital);
        
        // Prep equity curve array with static entry points
        state.portfolio.equityCurve = new Array(state.candles.length).fill(state.settings.startingCapital);
        for(let i=0; i<=50; i++) {
            state.portfolio.equityCurve[i] = state.settings.startingCapital;
        }
        
        calculateDrawdowns();
        updateMetricsDashboard();
        updateTradeLogTable();
        renderPriceChart();
        renderEquityCurveChart();
        updateSandboxControlButtons();
        
    } else { // Backtest
        backtestBtn.classList.add('active');
        sandboxBtn.classList.remove('active');
        sandboxBtn.classList.remove('sandbox-mode-active');
        if (sandboxWidget) sandboxWidget.style.display = 'none';
        
        runBacktest();
    }
}

// --- CONFIGURATION UPDATES ---
function reloadSimulationData() {
    // Collect settings from UI
    let assetSel = document.getElementById('asset-select');
    let regimeSel = document.getElementById('regime-select');
    let barsSlider = document.getElementById('bars-slider');
    let feeInput = document.getElementById('fee-input');
    let slippageInput = document.getElementById('slippage-input');
    let capitalInput = document.getElementById('capital-input');
    let sizeSlider = document.getElementById('sizing-slider');
    let stopLossInput = document.getElementById('sl-input');
    let takeProfitInput = document.getElementById('tp-input');
    
    if (assetSel) state.settings.asset = assetSel.value;
    if (regimeSel) state.settings.regime = regimeSel.value;
    if (barsSlider) state.settings.barsCount = parseInt(barsSlider.value);
    if (feeInput) state.settings.fee = parseFloat(feeInput.value) || 0;
    if (slippageInput) state.settings.slippage = parseFloat(slippageInput.value) || 0;
    if (capitalInput) state.settings.startingCapital = parseFloat(capitalInput.value) || 10000;
    if (sizeSlider) state.settings.positionSizing = parseInt(sizeSlider.value);
    if (stopLossInput) state.settings.stopLoss = parseFloat(stopLossInput.value) || 0;
    if (takeProfitInput) state.settings.takeProfit = parseFloat(takeProfitInput.value) || 0;
    
    // Redraw Strategy parameters
    let stratSel = document.getElementById('strategy-select');
    if (stratSel) state.settings.strategy = stratSel.value;
    
    // Specific parameters
    let fastMA = document.getElementById('param-sma-fast');
    let slowMA = document.getElementById('param-sma-slow');
    if (fastMA) state.settings.smaFastPeriod = parseInt(fastMA.value);
    if (slowMA) state.settings.smaSlowPeriod = parseInt(slowMA.value);
    
    let rsiP = document.getElementById('param-rsi-period');
    let rsiOS = document.getElementById('param-rsi-oversold');
    let rsiOB = document.getElementById('param-rsi-overbought');
    if (rsiP) state.settings.rsiPeriod = parseInt(rsiP.value);
    if (rsiOS) state.settings.rsiOversold = parseInt(rsiOS.value);
    if (rsiOB) state.settings.rsiOverbought = parseInt(rsiOB.value);
    
    let bbP = document.getElementById('param-bb-period');
    let bbSD = document.getElementById('param-bb-stddev');
    if (bbP) state.settings.bbPeriod = parseInt(bbP.value);
    if (bbSD) state.settings.bbStdDev = parseFloat(bbSD.value);
    
    // Custom rules inputs
    let cBuyInd1 = document.getElementById('custom-buy-ind1');
    let cBuyOp = document.getElementById('custom-buy-op');
    let cBuyInd2 = document.getElementById('custom-buy-ind2');
    let cSellInd1 = document.getElementById('custom-sell-ind1');
    let cSellOp = document.getElementById('custom-sell-op');
    let cSellInd2 = document.getElementById('custom-sell-ind2');
    
    if (cBuyInd1) {
        state.settings.customRules.buy.ind1 = cBuyInd1.value;
        state.settings.customRules.buy.op = cBuyOp.value;
        state.settings.customRules.buy.ind2 = cBuyInd2.value;
        
        state.settings.customRules.sell.ind1 = cSellInd1.value;
        state.settings.customRules.sell.op = cSellOp.value;
        state.settings.customRules.sell.ind2 = cSellInd2.value;
    }
    
    // Generate new candles & recalculate indicators
    state.candles = generateMarketData(state.settings.regime, state.settings.barsCount, state.settings.asset);
    updateIndicators();
    
    // Description text update
    updateStrategyDescriptionText();
    
    // Reset backtest or sandbox
    setSimMode(state.settings.mode);
}

function updateStrategyDescriptionText() {
    let box = document.getElementById('strategy-description-box');
    if (!box) return;
    
    let html = '';
    let strat = state.settings.strategy;
    
    if (strat === 'sma_cross') {
        html = `Triggers <strong>BUY</strong> when the Fast SMA (${state.settings.smaFastPeriod}) crosses above the Slow SMA (${state.settings.smaSlowPeriod}). Triggers <strong>SELL (Close)</strong> when it crosses below. Works best in trending markets.`;
    } else if (strat === 'rsi_reversion') {
        html = `Triggers <strong>BUY</strong> when RSI (${state.settings.rsiPeriod}) crosses below oversold (${state.settings.rsiOversold}) and exits or enters <strong>SELL</strong> when RSI crosses above overbought (${state.settings.rsiOverbought}). Best for sideways channels.`;
    } else if (strat === 'bb_breakout') {
        html = `Triggers <strong>BUY</strong> when price closes above the Upper Bollinger Band (${state.settings.bbPeriod}, ${state.settings.bbStdDev}σ). Triggers <strong>SELL</strong> when price closes below the Lower Bollinger Band. Used for volatility expansion.`;
    } else if (strat === 'custom') {
        html = `Evaluates your custom visual rules. Buy Condition: <strong>${state.settings.customRules.buy.ind1}</strong> ${state.settings.customRules.buy.op} <strong>${state.settings.customRules.buy.ind2}</strong>. Sell Condition: <strong>${state.settings.customRules.sell.ind1}</strong> ${state.settings.customRules.sell.op} <strong>${state.settings.customRules.sell.ind2}</strong>.`;
    }
    box.innerHTML = html;
}

// Display/hide settings sections depending on active strategy selection
function updateSettingsPanelVisibility() {
    let val = document.getElementById('strategy-select').value;
    
    document.getElementById('sma-settings').style.display = val === 'sma_cross' ? 'block' : 'none';
    document.getElementById('rsi-settings').style.display = val === 'rsi_reversion' ? 'block' : 'none';
    document.getElementById('bb-settings').style.display = val === 'bb_breakout' ? 'block' : 'none';
    document.getElementById('custom-settings').style.display = val === 'custom' ? 'block' : 'none';
}

// Tabs UI Toggler
function initTabEvents() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            let tabId = btn.getAttribute('data-tab');
            
            // Deactivate others
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            
            btn.classList.add('active');
            let content = document.getElementById(`tab-${tabId}`);
            if (content) content.classList.add('active');
            
            state.ui.activeTab = tabId;
        });
    });
}

// Exports the trade log to CSV
function exportTradeLogToCSV() {
    let trades = state.portfolio.trades;
    if (trades.length === 0) return;
    
    let curSym = getCurrencySymbol();
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += `Trade ID,Entry Time,Type,Entry Price,Exit Time,Exit Price,Net Profit (${curSym}),Profit (%),Status,Exit Reason,Commissions Paid (${curSym})\n`;
    
    trades.forEach(t => {
        csvContent += `${t.id},${t.entryTime},${t.type},${t.entryPrice},${t.exitTime || ''},${t.exitPrice || ''},${t.profit || 0},${t.profitPercent || 0},${t.status},${t.exitReason || ''},${t.commission || 0}\n`;
    });
    
    let encodedUri = encodeURI(csvContent);
    let link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `alphatrader_log_${state.settings.asset}_${state.settings.strategy}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
    // Parse F&O CSVs on launch
    parsedNifty50 = parseCSV(NIFTY50_CSV);
    parsedAllFNO = parseCSV(ALL_FNO_CSV);
    
    // Initialize asset dropdown
    updateAssetDropdown();

    // Set initial configuration
    lucide.createIcons();
    initTabEvents();
    initChartEvents();
    
    // Sliders dynamic value binders
    const bindSliderVal = (sliderId, valId, suffix = '') => {
        let s = document.getElementById(sliderId);
        let v = document.getElementById(valId);
        if (s && v) {
            s.addEventListener('input', () => {
                v.innerText = s.value + suffix;
            });
        }
    };
    
    bindSliderVal('bars-slider', 'bars-val');
    bindSliderVal('sizing-slider', 'sizing-val', '%');
    
    // Event listener bindings
    let catSelect = document.getElementById('asset-category-select');
    if (catSelect) {
        catSelect.addEventListener('change', () => {
            updateAssetDropdown();
            reloadSimulationData();
        });
    }

    document.getElementById('strategy-select').addEventListener('change', () => {
        updateSettingsPanelVisibility();
        reloadSimulationData();
    });
    
    // Forms reload triggers
    const inputs = ['asset-select', 'regime-select', 'bars-slider', 'fee-input', 'slippage-input', 'capital-input', 
                    'sizing-slider', 'sl-input', 'tp-input', 'param-sma-fast', 'param-sma-slow', 'param-rsi-period', 
                    'param-rsi-oversold', 'param-rsi-overbought', 'param-bb-period', 'param-bb-stddev', 
                    'custom-buy-ind1', 'custom-buy-op', 'custom-buy-ind2', 'custom-sell-ind1', 'custom-sell-op', 'custom-sell-ind2'];
                    
    inputs.forEach(id => {
        let el = document.getElementById(id);
        if (el) {
            el.addEventListener('change', reloadSimulationData);
            if (el.tagName === 'INPUT' && el.type === 'range') {
                el.addEventListener('input', reloadSimulationData);
            }
        }
    });

    // Control buttons bindings
    document.getElementById('run-backtest-btn').addEventListener('click', () => {
        reloadSimulationData();
    });
    
    document.getElementById('export-csv-btn').addEventListener('click', exportTradeLogToCSV);
    
    document.getElementById('mode-backtest-btn').addEventListener('click', () => setSimMode('backtest'));
    document.getElementById('mode-sandbox-btn').addEventListener('click', () => setSimMode('sandbox'));
    
    // Simulator buttons bindings
    document.getElementById('sim-play-btn').addEventListener('click', toggleSandboxPlay);
    document.getElementById('sim-step-btn').addEventListener('click', stepSandboxForward);
    
    document.getElementById('sim-speed-1x').addEventListener('click', () => setSandboxSpeed(1));
    document.getElementById('sim-speed-2x').addEventListener('click', () => setSandboxSpeed(2));
    document.getElementById('sim-speed-5x').addEventListener('click', () => setSandboxSpeed(5));
    document.getElementById('sim-speed-10x').addEventListener('click', () => setSandboxSpeed(10));
    
    // Trade buttons bindings
    document.getElementById('sandbox-buy-btn').addEventListener('click', () => handleManualSandboxTrade('BUY_LONG'));
    document.getElementById('sandbox-sell-btn').addEventListener('click', () => handleManualSandboxTrade('SELL_SHORT'));
    document.getElementById('sandbox-close-btn').addEventListener('click', () => handleManualSandboxTrade('CLOSE'));
    
    // Chart Scroll binding
    let scrollSlider = document.getElementById('chart-scroll-slider');
    if (scrollSlider) {
        scrollSlider.addEventListener('input', () => {
            handleChartScroll(parseInt(scrollSlider.value));
        });
    }
    
    document.getElementById('chart-zoom-in').addEventListener('click', () => handleChartZoom(true));
    document.getElementById('chart-zoom-out').addEventListener('click', () => handleChartZoom(false));

    // Boot up
    updateSettingsPanelVisibility();
    reloadSimulationData();
    resizeCanvas();
    
    // Recenter canvas on load completion
    setTimeout(resizeCanvas, 300);
});
