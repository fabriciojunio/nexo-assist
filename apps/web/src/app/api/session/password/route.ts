import { cookies } from 'next/headers';
import { newPasswordSchema } from '../../../../server/accounts.ts';
import { AppError } from '../../../../server/errors.ts';
import { readBody, route, sessionCookie } from '../../../../server/http.ts';

export const POST = route('any', async ({ app, user, request }) => {
  // As contas da demonstração são compartilhadas: trocar a senha trancaria os outros visitantes.
  if (app.company.isDemo) throw new AppError(403, 'As contas da demonstração não trocam de senha.');
  const passwords = await readBody(request, newPasswordSchema);
  const token = (await cookies()).get(sessionCookie(app))?.value ?? '';
  await app.accounts.changePassword(user, token, passwords);
  app.logger.info('password_changed', { userId: user.id });
});
