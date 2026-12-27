import { EmployeeChat } from '../components/employee-chat.tsx';
import { requirePageUser } from '../server/http.ts';
import { runtime } from '../server/runtime.ts';

export default async function ChatPage() {
  const user = await requirePageUser('employee');
  const { desk } = await runtime();
  return <EmployeeChat user={user} initial={await desk.current(user)} />;
}
