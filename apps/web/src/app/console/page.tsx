import { AnalystConsole } from '../../components/analyst-console.tsx';
import { requirePageUser } from '../../server/http.ts';
import { runtime } from '../../server/runtime.ts';

export default async function ConsolePage() {
  const user = await requirePageUser('analyst');
  const { desk } = await runtime();
  return <AnalystConsole user={user} initial={await desk.list()} />;
}
