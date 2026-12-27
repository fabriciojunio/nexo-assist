import { notFound } from '../../../../../../server/errors.ts';
import { messageSchema, readBody, route } from '../../../../../../server/http.ts';

export const POST = route<{ id: string; action: string }>(
  'analyst',
  async ({ app, user, correlationId, params, request }) => {
    const context = { user, correlationId };
    switch (params.action) {
      case 'assume':
        await app.desk.assume(context, params.id);
        break;
      case 'return':
        await app.desk.giveBack(context, params.id);
        break;
      case 'close':
        await app.desk.close(context, params.id);
        break;
      case 'reply':
        await app.desk.reply(context, params.id, (await readBody(request, messageSchema)).text);
        break;
      default:
        throw notFound();
    }
    return app.desk.inspect(context, params.id);
  },
);
