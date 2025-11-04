import { useState, useEffect } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { Download, Play, Square, TrendingUp, Zap, DollarSign, Activity } from 'lucide-react';
import { queryClient, apiRequest } from '@/lib/queryClient';
import { useToast } from '@/hooks/use-toast';

interface Route {
  id: number;
  tokenIn: string;
  tokenOut: string;
  dexPath: string;
  expectedProfit: string;
  profitPercent: string;
  gasCostEstimate: string;
  selected: boolean;
}

interface Session {
  id: number;
  amount: string;
  status: string;
  currentPnlUsdt: string;
  healthFactor: string;
  gasUsedMatic: string;
  currentPrice: string;
  filledPercent: string;
  autoReinvest: boolean;
  nextReinvestAt: string | null;
}

export default function ContractTrading() {
  const { toast } = useToast();
  const [currentStep, setCurrentStep] = useState(1);
  const [amount, setAmount] = useState(1000);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [selectedRoutes, setSelectedRoutes] = useState<number[]>([]);
  const [autoReinvest, setAutoReinvest] = useState(false);
  const [routes, setRoutes] = useState<Route[]>([]);

  const { data: balance } = useQuery({
    queryKey: ['/api/contract/balance'],
    refetchInterval: 10000,
  });

  const { data: pnlData, refetch: refetchPnl } = useQuery<Session>({
    queryKey: ['/api/contract/pnl', sessionId],
    enabled: !!sessionId && currentStep >= 2,
    refetchInterval: 5000,
  });

  const scanMutation = useMutation({
    mutationFn: async (data: { amount: number }) =>
      apiRequest('/api/contract/scan', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: (data) => {
      setSessionId(data.sessionId);
      setRoutes(data.routes || []);
      toast({
        title: '✅ Сканирование завершено',
        description: `Найдено ${data.routes?.length || 0} профитных маршрутов`,
      });
    },
    onError: (error: any) => {
      toast({
        title: '❌ Ошибка сканирования',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const executeMutation = useMutation({
    mutationFn: async (data: { sessionId: number; selectedRouteIds: number[]; autoReinvest: boolean; signatureHash: string }) =>
      apiRequest('/api/contract/execute', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => {
      setCurrentStep(2);
      refetchPnl();
      toast({
        title: '🚀 Торговля запущена',
        description: 'Meta-транзакция отправлена, ожидайте выполнения',
      });
    },
    onError: (error: any) => {
      toast({
        title: '❌ Ошибка запуска',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const stopMutation = useMutation({
    mutationFn: async (data: { sessionId: number; withdraw: boolean }) =>
      apiRequest('/api/contract/stop', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: (data) => {
      setCurrentStep(3);
      toast({
        title: data.withdraw ? '💰 Профит выведен' : '⏸️ Торговля остановлена',
        description: data.message,
      });
    },
    onError: (error: any) => {
      toast({
        title: '❌ Ошибка остановки',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const handleScan = () => {
    if (amount < 1) {
      toast({
        title: '⚠️ Некорректная сумма',
        description: 'Минимальная сумма: 1 USDT',
        variant: 'destructive',
      });
      return;
    }
    scanMutation.mutate({ amount });
  };

  const handleExecute = () => {
    if (!sessionId || selectedRoutes.length === 0) {
      toast({
        title: '⚠️ Выберите маршруты',
        description: 'Необходимо выбрать хотя бы один маршрут',
        variant: 'destructive',
      });
      return;
    }
    const mockSignature = '0x' + Math.random().toString(16).substring(2, 66);
    executeMutation.mutate({
      sessionId,
      selectedRouteIds: selectedRoutes,
      autoReinvest,
      signatureHash: mockSignature,
    });
  };

  const handleStop = (withdraw: boolean) => {
    if (!sessionId) return;
    stopMutation.mutate({ sessionId, withdraw });
  };

  const toggleRoute = (routeId: number) => {
    setSelectedRoutes((prev) =>
      prev.includes(routeId) ? prev.filter((id) => id !== routeId) : [...prev, routeId]
    );
  };

  const selectAllRoutes = () => {
    setSelectedRoutes(routes.map((r) => r.id));
  };

  const totalExpectedProfit = routes
    .filter((r) => selectedRoutes.includes(r.id))
    .reduce((sum, r) => sum + parseFloat(r.expectedProfit), 0);

  const maxAmount = balance?.maxAmount || 0;
  const fee = amount * 0.005;
  const amountAfterFee = amount - fee;

  return (
    <div className="container mx-auto p-6 space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Zap className="w-6 h-6 text-yellow-500" />
            Торговля с контракта
          </CardTitle>
          <CardDescription>
            Полный цикл торговли без собственного депозита - используется только баланс контракта
          </CardDescription>
        </CardHeader>
      </Card>

      {balance && (
        <Alert>
          <Activity className="w-4 h-4" />
          <AlertDescription>
            <div className="grid grid-cols-4 gap-4 text-sm">
              <div>
                <span className="text-muted-foreground">Баланс контракта:</span>
                <span className="ml-2 font-bold">{parseFloat(balance.balance).toFixed(2)} USDT</span>
              </div>
              <div>
                <span className="text-muted-foreground">Макс. для торговли:</span>
                <span className="ml-2 font-bold text-green-600">{maxAmount.toFixed(2)} USDT</span>
              </div>
              <div>
                <span className="text-muted-foreground">Flash Fee (0.5%):</span>
                <span className="ml-2 font-bold">{balance.fee.toFixed(2)} USDT</span>
              </div>
              <div>
                <span className="text-muted-foreground">Gas Cushion:</span>
                <span className="ml-2 font-bold">{balance.cushion} USDT</span>
              </div>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {pnlData && currentStep >= 2 && (
        <Card className="border-2 border-green-500">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-green-500" />
              Live Аналитика
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-5 gap-4">
              <div>
                <div className="text-sm text-muted-foreground">PnL</div>
                <div className="text-2xl font-bold text-green-600">
                  +{parseFloat(pnlData.currentPnlUsdt || '0').toFixed(2)} USDT
                </div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Health Factor</div>
                <div className="text-2xl font-bold">{parseFloat(pnlData.healthFactor || '1.5').toFixed(2)}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Gas</div>
                <div className="text-2xl font-bold">{parseFloat(pnlData.gasUsedMatic || '0').toFixed(4)} MATIC</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Цена</div>
                <div className="text-2xl font-bold">${parseFloat(pnlData.currentPrice || '1').toFixed(4)}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Заполнено</div>
                <Progress value={parseFloat(pnlData.filledPercent || '0')} className="mt-2" />
                <div className="text-xs mt-1">{pnlData.filledPercent}%</div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Tabs value={`step${currentStep}`} className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="step1" disabled={currentStep !== 1}>
            Шаг 1: Выбор суммы
          </TabsTrigger>
          <TabsTrigger value="step2" disabled={currentStep !== 2}>
            Шаг 2: Торговля
          </TabsTrigger>
          <TabsTrigger value="step3" disabled={currentStep !== 3}>
            Шаг 3: Реинвест
          </TabsTrigger>
        </TabsList>

        <TabsContent value="step1" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Выбор суммы и сканирование сделок</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <div className="flex justify-between mb-2">
                  <label className="text-sm font-medium">Сумма для торговли</label>
                  <span className="text-sm font-bold">{amount} USDT</span>
                </div>
                <Slider
                  value={[amount]}
                  onValueChange={(val) => setAmount(val[0])}
                  min={1}
                  max={maxAmount}
                  step={100}
                  disabled={scanMutation.isPending}
                  data-testid="slider-amount"
                />
                <div className="flex justify-between mt-2 text-xs text-muted-foreground">
                  <span>Минимум: 1 USDT</span>
                  <span>Максимум: {maxAmount.toFixed(0)} USDT</span>
                </div>
                <div className="mt-2 text-sm">
                  Сумма после fee: <span className="font-bold text-green-600">{amountAfterFee.toFixed(2)} USDT</span>
                </div>
              </div>

              <Button
                onClick={handleScan}
                disabled={scanMutation.isPending || amount < 1}
                className="w-full"
                size="lg"
                data-testid="button-scan"
              >
                {scanMutation.isPending ? 'Сканирование...' : '🔍 Найти профитные сделки'}
              </Button>

              {routes.length > 0 && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <h3 className="font-semibold">Найденные маршруты ({routes.length})</h3>
                    <Button onClick={selectAllRoutes} variant="outline" size="sm" data-testid="button-select-all">
                      Выбрать все
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {routes.map((route) => (
                      <Card
                        key={route.id}
                        className={`cursor-pointer transition-all ${
                          selectedRoutes.includes(route.id) ? 'border-2 border-green-500' : ''
                        }`}
                        onClick={() => toggleRoute(route.id)}
                        data-testid={`card-route-${route.id}`}
                      >
                        <CardContent className="p-4">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-4">
                              <Checkbox
                                checked={selectedRoutes.includes(route.id)}
                                onCheckedChange={() => toggleRoute(route.id)}
                                data-testid={`checkbox-route-${route.id}`}
                              />
                              <div>
                                <div className="font-medium">
                                  {route.tokenIn} → {route.tokenOut}
                                </div>
                                <div className="text-sm text-muted-foreground">{route.dexPath}</div>
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-bold text-green-600">+{route.expectedProfit} USDT</div>
                              <div className="text-sm text-muted-foreground">{route.profitPercent}% профит</div>
                              <div className="text-xs text-muted-foreground">Gas: {route.gasCostEstimate} MATIC</div>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>

                  {selectedRoutes.length > 0 && (
                    <Alert>
                      <DollarSign className="w-4 h-4" />
                      <AlertDescription>
                        Ожидаемый профит: <span className="font-bold text-green-600">+{totalExpectedProfit.toFixed(2)} USDT</span>
                      </AlertDescription>
                    </Alert>
                  )}

                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="autoReinvest"
                      checked={autoReinvest}
                      onCheckedChange={(checked) => setAutoReinvest(checked as boolean)}
                      data-testid="checkbox-auto-reinvest"
                    />
                    <label htmlFor="autoReinvest" className="text-sm font-medium cursor-pointer">
                      Включить авто-реинвест каждые 30 минут
                    </label>
                  </div>

                  <Button
                    onClick={handleExecute}
                    disabled={executeMutation.isPending || selectedRoutes.length === 0}
                    className="w-full"
                    size="lg"
                    data-testid="button-execute"
                  >
                    {executeMutation.isPending ? 'Запуск...' : '🚀 Запустить торговлю (1 клик)'}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="step2" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Play className="w-5 h-5 text-green-500" />
                Автоматическая торговля
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="flex justify-between mb-2">
                  <span className="text-sm">Прогресс выполнения</span>
                  <Badge variant={pnlData?.status === 'SUCCESS' ? 'default' : 'secondary'}>
                    {pnlData?.status || 'EXECUTING'}
                  </Badge>
                </div>
                <Progress value={parseFloat(pnlData?.filledPercent || '0')} className="h-3" />
                <div className="text-xs text-muted-foreground mt-1">Заполнено: {pnlData?.filledPercent || '0'}%</div>
              </div>

              <Separator />

              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Статус:</span>
                  <span className="font-medium">{pnlData?.status || 'EXECUTING'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Текущий PnL:</span>
                  <span className="font-bold text-green-600">+{parseFloat(pnlData?.currentPnlUsdt || '0').toFixed(2)} USDT</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Ожидаемое время:</span>
                  <span className="font-medium">~15 сек</span>
                </div>
              </div>

              <Button
                onClick={() => handleStop(false)}
                disabled={stopMutation.isPending}
                variant="destructive"
                className="w-full"
                data-testid="button-stop"
              >
                <Square className="w-4 h-4 mr-2" />
                Остановить торговлю
              </Button>

              <Button
                onClick={() => handleStop(true)}
                disabled={stopMutation.isPending}
                variant="outline"
                className="w-full"
                data-testid="button-stop-withdraw"
              >
                <Download className="w-4 h-4 mr-2" />
                Остановить и вывести профит
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="step3" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Реинвест и результаты</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert>
                <TrendingUp className="w-4 h-4" />
                <AlertDescription>
                  {autoReinvest
                    ? `✅ Авто-реинвест включен. Следующий запуск: ${pnlData?.nextReinvestAt ? new Date(pnlData.nextReinvestAt).toLocaleTimeString() : 'скоро'}`
                    : '⏸️ Торговля остановлена. Профит остается в контракте.'}
                </AlertDescription>
              </Alert>

              <div className="text-center p-6 space-y-2">
                <div className="text-4xl font-bold text-green-600">
                  +{parseFloat(pnlData?.currentPnlUsdt || '0').toFixed(2)} USDT
                </div>
                <div className="text-muted-foreground">Итоговый профит</div>
              </div>

              <Button
                onClick={() => {
                  setCurrentStep(1);
                  setSessionId(null);
                  setSelectedRoutes([]);
                  setRoutes([]);
                }}
                className="w-full"
                data-testid="button-new-session"
              >
                Начать новую сессию
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
