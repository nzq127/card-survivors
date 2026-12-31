import { connect } from 'mqtt';

interface Provider {
  name: string;
  url: string;
}

const providers: Provider[] = [
  { name: 'HiveMQ', url: 'wss://broker.hivemq.com:8884/mqtt' },
  { name: 'EMQX', url: 'wss://broker.emqx.io:8084/mqtt' },
  { name: 'EMQX-CN', url: 'wss://broker-cn.emqx.io:8084/mqtt' },
  { name: 'Mosquitto', url: 'wss://test.mosquitto.org:8081/mqtt' },
];

interface Result {
  name: string;
  url: string;
  ok: boolean;
  detail: string;
}

function testProvider(name: string, url: string, timeoutMs: number): Promise<Result> {
  return new Promise((resolve) => {
    const topic = `minghun/v1/signalcheck/${Math.random().toString(36).slice(2)}`;
    let settled = false;
    let client;
    try {
      client = connect(url, {
        clientId: `minghun-check-${Math.random().toString(36).slice(2)}`,
        clean: true,
        connectTimeout: 8000,
        reconnectPeriod: 0,
      });
    } catch (e) {
      resolve({ name, url, ok: false, detail: `connect threw: ${(e as Error).message}` });
      return;
    }
    const finish = (ok: boolean, detail: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        client.end(true);
      } catch {
        /* ignore */
      }
      resolve({ name, url, ok, detail });
    };
    const timer = setTimeout(() => finish(false, 'timeout'), timeoutMs);
    client.on('connect', () => {
      client.subscribe(topic, { qos: 0 });
      setTimeout(() => {
        client.publish(topic, JSON.stringify({ v: 1, ping: Date.now() }), { qos: 0 });
      }, 300);
    });
    client.on('message', (t, msg) => {
      if (t === topic) {
        let ok = false;
        try {
          const obj = JSON.parse(msg.toString());
          ok = obj && obj.v === 1;
        } catch {
          ok = false;
        }
        finish(ok, ok ? 'pub/sub round-trip OK' : 'received malformed payload');
      }
    });
    client.on('error', (e: Error) => {
      finish(false, `error: ${e.message}`);
    });
  });
}

async function main(): Promise<void> {
  console.log('【信令连通性测试】MQTT over WSS 公共 broker（pub/sub 往返）');
  let reachable = 0;
  for (const p of providers) {
    const r = await testProvider(p.name, p.url, 11000);
    if (r.ok) reachable++;
    console.log(`${r.ok ? '✓' : '✗'} ${r.name} — ${r.url} — ${r.detail}`);
  }
  console.log(`结果：${reachable}/${providers.length} 个信令服务可用`);
  console.log(reachable >= 2 ? '结论：满足「至少 2 个免密钥信令服务」要求' : '结论：可用信令不足 2 个，请检查网络或调整 providers');
  process.exit(reachable >= 1 ? 0 : 1);
}

void main();