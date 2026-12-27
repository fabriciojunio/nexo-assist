import { route } from '../../../../../server/http.ts';

export const GET = route<{ id: string }>('analyst', ({ app, user, correlationId, params }) =>
  app.desk.inspect({ user, correlationId }, params.id),
);
