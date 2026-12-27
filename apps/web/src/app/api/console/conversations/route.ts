import { route } from '../../../../server/http.ts';

export const GET = route('analyst', ({ app }) => app.desk.list());
