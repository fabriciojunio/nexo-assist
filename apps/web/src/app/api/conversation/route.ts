import { route } from '../../../server/http.ts';

export const GET = route('employee', ({ app, user }) => app.desk.current(user));

/** Encerra a conversa atual e começa outra. */
export const POST = route('employee', ({ app, user }) => app.desk.startOver(user));
