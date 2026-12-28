/** Artigo da central de ajuda. `appliesTo` vazio vale para qualquer sistema. */
export type Article = {
  id: string;
  title: string;
  keywords: string;
  body: string;
  appliesTo: string[];
};

/** Central de ajuda da demonstração. Dados simulados. */
export const DEMO_ARTICLES: Article[] = [
  {
    id: 'KB-101',
    title: 'VPN com erro 809',
    keywords: 'vpn 809 conectar conexão rede remoto',
    body: 'Reinstale o cliente de VPN pelo portal de softwares e reinicie o computador. Vale apenas para Windows 10; no Windows 11, abra um chamado.',
    appliesTo: ['Windows 10'],
  },
  {
    id: 'KB-102',
    title: 'Horário do service desk',
    keywords: 'horário atendimento funciona plantão aberto expediente',
    body: 'De segunda a sexta, das 8h às 18h. Chamados críticos têm plantão 24 horas.',
    appliesTo: [],
  },
  {
    id: 'KB-103',
    title: 'Trocar a senha da rede',
    keywords: 'senha trocar esqueci expirou vencida rede login',
    body: 'Acesse senha.nexo.example, confirme pelo aplicativo autenticador e crie uma senha com 12 caracteres ou mais. A troca vale na hora para o computador, o e-mail e o Wi-Fi.',
    appliesTo: [],
  },
  {
    id: 'KB-104',
    title: 'Conectar ao Wi-Fi do escritório',
    keywords: 'wifi wi-fi rede sem fio conectar escritório visitante',
    body: 'Escolha a rede NEXO-CORP e entre com seu e-mail corporativo e a senha da rede. Visitantes usam NEXO-GUEST, com o código da recepção.',
    appliesTo: [],
  },
  {
    id: 'KB-105',
    title: 'Outlook não sincroniza no celular',
    keywords: 'outlook email e-mail celular sincronizar aplicativo',
    body: 'No aplicativo, remova a conta corporativa, reinicie o celular e adicione a conta de novo. Se o aparelho não estiver no portal de dispositivos, registre-o antes.',
    appliesTo: [],
  },
  {
    id: 'KB-106',
    title: 'Instalar programas pelo portal de softwares',
    keywords: 'instalar programa software licença portal aplicativo',
    body: 'Abra o Portal de Softwares no menu Iniciar, procure o programa e clique em Instalar. O que não aparece na lista precisa de um chamado de requisição, com o motivo do uso.',
    appliesTo: [],
  },
  {
    id: 'KB-107',
    title: 'Impressora não imprime',
    keywords: 'impressora imprimir fila papel impressão',
    body: 'Em Configurações, Impressoras, abra a fila, cancele os documentos parados e imprima uma página de teste. Se a fila travar de novo, abra um chamado com o número da etiqueta da impressora.',
    appliesTo: [],
  },
  {
    id: 'KB-108',
    title: 'Recebi um e-mail suspeito',
    keywords: 'phishing suspeito golpe link anexo email e-mail segurança',
    body: 'Não clique em links nem abra anexos. Use o botão Denunciar do Outlook. Se você já clicou ou digitou a senha, troque a senha agora e fale com um analista.',
    appliesTo: [],
  },
];
