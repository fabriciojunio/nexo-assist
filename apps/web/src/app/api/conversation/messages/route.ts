import type { StreamEvent } from '../../../../shared/types.ts';
import { AppError } from '../../../../server/errors.ts';
import { messageSchema, readBody, route } from '../../../../server/http.ts';

/** Segundos que a hospedagem deixa a resposta aberta: cobre o turno mais longo. */
export const maxDuration = 90;

/** Resposta em Server-Sent Events: ações, texto e, por último, a conversa já gravada. */
export const POST = route('employee', async ({ app, user, correlationId, request }) => {
  const { text } = await readBody(request, messageSchema);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // A pessoa pode fechar a página no meio: o turno termina e fica gravado do mesmo jeito.
      const whileOpen = (action: () => void): void => {
        if (!request.signal.aborted) action();
      };
      const send = (event: StreamEvent): void => {
        whileOpen(() => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        });
      };
      try {
        const conversation = await app.desk.send({ user, correlationId }, text, (event) => {
          if (event.type !== 'card') send(event);
        });
        send({ type: 'conversation', conversation });
      } catch (error) {
        const isExpected = error instanceof AppError;
        if (!isExpected) app.logger.error('turn_failed', { correlationId, error });
        send({ type: 'error', message: isExpected ? error.message : 'Algo deu errado. Tente de novo.' });
      }
      whileOpen(() => {
        controller.close();
      });
    },
  });
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform' },
  });
});
