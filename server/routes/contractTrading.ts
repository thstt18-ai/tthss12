import { Router } from 'express';
import { storage } from '../storage';
import { z } from 'zod';
import { ethers } from 'ethers';

const router = Router();
const DEMO_USER_ID = "demo-user-1";

router.post('/scan', async (req, res) => {
  try {
    const { amount } = req.body;

    if (!amount || amount < 1) {
      return res.status(400).json({ error: 'Сумма должна быть >= 1 USDT' });
    }

    const balanceUsdt = 10000;
    const fee = balanceUsdt * 0.005;
    const cushion = 1;
    const maxAmount = balanceUsdt - fee - cushion;

    if (amount > maxAmount) {
      return res.status(400).json({
        error: `Сумма превышает максимально доступную: ${maxAmount.toFixed(2)} USDT`,
        contractBalance: balanceUsdt,
        maxAmount
      });
    }

    const mockRoutes = [
      {
        tokenIn: 'USDT',
        tokenOut: 'USDC',
        dexPath: 'QuickSwap → UniswapV3',
        expectedProfit: (amount * 0.0035).toFixed(2),
        profitPercent: '0.35',
        gasCostEstimate: '0.001',
        routeData: { route: ['USDT', 'USDC'], dexes: ['quickswap', 'uniswap_v3'] }
      },
      {
        tokenIn: 'USDT',
        tokenOut: 'EURS',
        dexPath: 'Sushiswap → Balancer',
        expectedProfit: (amount * 0.0032).toFixed(2),
        profitPercent: '0.32',
        gasCostEstimate: '0.0012',
        routeData: { route: ['USDT', 'EURS'], dexes: ['sushiswap', 'balancer'] }
      },
      {
        tokenIn: 'USDC',
        tokenOut: 'USDT',
        dexPath: 'Curve → DODO',
        expectedProfit: (amount * 0.003).toFixed(2),
        profitPercent: '0.30',
        gasCostEstimate: '0.0015',
        routeData: { route: ['USDC', 'USDT'], dexes: ['curve', 'dodo'] }
      }
    ];

    const session = await storage.createContractTradingSession(DEMO_USER_ID, {
      amount: amount.toString(),
      contractBalance: balanceUsdt.toString(),
      expectedProfit: mockRoutes.reduce((sum, r) => sum + parseFloat(r.expectedProfit), 0).toString(),
      status: 'PENDING',
      autoReinvest: false,
    });

    for (const route of mockRoutes) {
      await storage.createContractRoute(DEMO_USER_ID, {
        sessionId: session.id,
        tokenIn: route.tokenIn,
        tokenOut: route.tokenOut,
        dexPath: route.dexPath,
        expectedProfit: route.expectedProfit,
        profitPercent: route.profitPercent,
        gasCostEstimate: route.gasCostEstimate,
        routeData: route.routeData,
        selected: false,
        executed: false,
      });
    }

    const routes = await storage.getContractRoutes(DEMO_USER_ID, session.id);

    res.json({
      sessionId: session.id,
      routes,
      contractBalance: balanceUsdt,
      maxAmount,
      totalExpectedProfit: mockRoutes.reduce((sum, r) => sum + parseFloat(r.expectedProfit), 0).toFixed(2)
    });
  } catch (error: any) {
    console.error('Contract scan error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/execute', async (req, res) => {
  try {
    const { sessionId, selectedRouteIds, autoReinvest, signatureHash } = req.body;

    if (!sessionId || !selectedRouteIds || selectedRouteIds.length === 0) {
      return res.status(400).json({ error: 'Не выбраны маршруты для выполнения' });
    }

    const session = await storage.getContractTradingSessionById(DEMO_USER_ID, sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Сессия не найдена' });
    }

    await storage.selectContractRoutes(DEMO_USER_ID, selectedRouteIds);

    const mockTxHash = '0x' + Math.random().toString(16).substring(2, 66);
    const mockMetaTxHash = '0x' + Math.random().toString(16).substring(2, 66);

    const updatedSession = await storage.updateContractTradingSession(DEMO_USER_ID, sessionId, {
      status: 'EXECUTING',
      signatureHash,
      txHash: mockTxHash,
      metaTxHash: mockMetaTxHash,
      autoReinvest: autoReinvest || false,
      reinvestInterval: 30,
      nextReinvestAt: autoReinvest ? new Date(Date.now() + 30 * 60 * 1000) : null,
      startedAt: new Date(),
      filledPercent: '0',
    });

    setTimeout(async () => {
      const profit = parseFloat(session.expectedProfit || '0') * 0.95;
      await storage.updateContractTradingSession(DEMO_USER_ID, sessionId, {
        status: 'SUCCESS',
        filledPercent: '100',
        currentPnlUsdt: profit.toString(),
        finalProfit: profit.toString(),
        completedAt: new Date(),
      });
    }, 15000);

    res.json({
      success: true,
      session: updatedSession,
      txHash: mockTxHash,
      metaTxHash: mockMetaTxHash,
      message: 'Торговля запущена успешно'
    });
  } catch (error: any) {
    console.error('Contract execute error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/pnl/:sessionId', async (req, res) => {
  try {
    const sessionId = parseInt(req.params.sessionId);
    const session = await storage.getContractTradingSessionById(DEMO_USER_ID, sessionId);

    if (!session) {
      return res.status(404).json({ error: 'Сессия не найдена' });
    }

    const config = await storage.getBotConfig(DEMO_USER_ID);
    let healthFactor = '1.5';
    let currentPrice = '0.9998';
    let gasUsed = '0.001';

    if (config?.flashLoanContract) {
      try {
        const provider = new ethers.JsonRpcProvider(
          config.networkMode === 'mainnet' ? config.polygonRpcUrl : config.polygonTestnetRpcUrl
        );
        const contractAbi = ['function getHealthFactor() view returns (uint256)'];
        const contract = new ethers.Contract(config.flashLoanContract, contractAbi, provider);
        const hf = await contract.getHealthFactor();
        healthFactor = ethers.formatUnits(hf, 18);
      } catch (error) {
        console.warn('Could not fetch health factor:', error);
      }
    }

    res.json({
      sessionId: session.id,
      status: session.status,
      currentPnlUsdt: session.currentPnlUsdt || '0',
      healthFactor,
      gasUsedMatic: session.gasUsedMatic || gasUsed,
      currentPrice,
      filledPercent: session.filledPercent || '0',
      autoReinvest: session.autoReinvest,
      nextReinvestAt: session.nextReinvestAt,
    });
  } catch (error: any) {
    console.error('Contract PnL error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/stop', async (req, res) => {
  try {
    const { sessionId, withdraw } = req.body;

    if (!sessionId) {
      return res.status(400).json({ error: 'ID сессии не указан' });
    }

    const session = await storage.getContractTradingSessionById(DEMO_USER_ID, sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Сессия не найдена' });
    }

    const stoppedSession = await storage.stopContractTradingSession(DEMO_USER_ID, sessionId);

    if (withdraw) {
      const mockWithdrawTxHash = '0x' + Math.random().toString(16).substring(2, 66);
      await storage.updateContractTradingSession(DEMO_USER_ID, sessionId, {
        withdrawnToWallet: true,
        withdrawTxHash: mockWithdrawTxHash,
      });

      return res.json({
        success: true,
        session: stoppedSession,
        withdrawTxHash: mockWithdrawTxHash,
        message: 'Торговля остановлена, профит выведен на кошелек'
      });
    }

    res.json({
      success: true,
      session: stoppedSession,
      message: 'Торговля остановлена'
    });
  } catch (error: any) {
    console.error('Contract stop error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/sessions', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 20;
    const sessions = await storage.getContractTradingSessions(DEMO_USER_ID, limit);
    res.json(sessions);
  } catch (error: any) {
    console.error('Contract sessions error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/balance', async (req, res) => {
  try {
    const config = await storage.getBotConfig(DEMO_USER_ID);
    if (!config || !config.flashLoanContract) {
      return res.status(400).json({ error: 'Контракт не настроен' });
    }

    const provider = new ethers.JsonRpcProvider(
      config.networkMode === 'mainnet' ? config.polygonRpcUrl : config.polygonTestnetRpcUrl
    );

    const usdtAddress = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F';
    const erc20Abi = ['function balanceOf(address) view returns (uint256)'];
    const usdtContract = new ethers.Contract(usdtAddress, erc20Abi, provider);

    const balance = await usdtContract.balanceOf(config.flashLoanContract);
    const balanceUsdt = parseFloat(ethers.formatUnits(balance, 6));

    const fee = balanceUsdt * 0.005;
    const cushion = 1;
    const maxAmount = balanceUsdt - fee - cushion;

    res.json({
      balance: balanceUsdt,
      fee,
      cushion,
      maxAmount: maxAmount > 0 ? maxAmount : 0
    });
  } catch (error: any) {
    console.error('Contract balance error:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
