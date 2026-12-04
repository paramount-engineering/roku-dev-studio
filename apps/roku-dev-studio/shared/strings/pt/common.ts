/**
 * Common UI strings reused across windows/components (buttons, generic labels,
 * status words). Area-specific strings live in their own module (settings.ts, …).
 *
 * Casing follows the app convention (see the ui-text-casing rule): short
 * labels/buttons → Title Case; full sentences → Sentence case.
 */
export const common = {
  save: 'Salvar',
  open: 'Abrir',
  cancel: 'Cancelar',
  allFiles: 'Todos os arquivos',
  close: 'Fechar',
  openInNewWindow: 'Abrir em nova janela',
  resume: 'Retomar',
  pause: 'Pausar',
  status: 'Status',
  ok: 'OK',
  apply: 'Aplicar',
  retry: 'Repetir',
  remove: 'Remover',
  delete: 'Excluir',
  copy: 'Copiar',
  copied: '✓ Copiado!',
  clear: 'Limpar',
  reset: 'Redefinir',
  edit: 'Editar',
  add: 'Adicionar',
  collapse: 'Recolher',
  expand: 'Expandir',
  done: 'Concluído',
  yes: 'Sim',
  no: 'Não',
  loading: 'Carregando…',
  scanning: 'Verificando…',
  saving: 'Salvando…',
  connect: 'Conectar',
  disconnect: 'Desconectar',
  connected: 'Conectado',
  disconnected: 'Desconectado',
  refresh: 'Atualizar',
  search: 'Buscar',

  // Shared error copy
  error: 'Erro',
  couldNotOpenFile: 'Não foi possível abrir o arquivo selecionado.',
  cannotBeUndone: 'Isso não pode ser desfeito.',
};
