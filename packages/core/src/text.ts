const STOPWORDS = new Set(
  `a ao aos aparece as com como da das de do dos e ela ele em essa esse esta estou eu foi ha isso ja
  mais mas me meu meus minha minhas muito na nao nas no nos o os ou para pela pelo por porque pra
  preciso qual quando que quero se sem ser seu seus so sua tem tenho ter uma um voce ola oi bom boa
  dia tarde noite favor ajuda ajudar desde hoje ontem agora ainda aqui problema erro fica ficou`
    .split(/\s+/)
    .filter(Boolean),
);

/** Minúsculas, sem acento e sem pontuação: "Conexão VPN!" vira "conexao vpn". */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Termos relevantes, com plural simples reduzido para "senhas" casar com "senha". */
export function terms(text: string): Set<string> {
  const words = normalize(text)
    .split(' ')
    .filter((word) => word.length > 1 && !STOPWORDS.has(word))
    .map((word) => (word.length > 4 && word.endsWith('s') ? word.slice(0, -1) : word));
  return new Set(words);
}
