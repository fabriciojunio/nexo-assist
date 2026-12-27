import { notFound } from '../../../../../server/errors.ts';
import { draftEditSchema, readBody, route } from '../../../../../server/http.ts';

export const POST = route<{ id: string; action: string }>(
  'employee',
  async ({ app, user, correlationId, params, request }) => {
    const context = { user, correlationId };
    switch (params.action) {
      case 'confirm':
        return app.desk.confirm(context, params.id);
      case 'cancel':
        return app.desk.cancel(context, params.id);
      case 'edit':
        return app.desk.edit(context, params.id, await readBody(request, draftEditSchema));
      default:
        throw notFound();
    }
  },
);
