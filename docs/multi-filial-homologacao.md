# Multi-Filial 1.0 — homologação
## Escopo
- Branch isolada; nenhuma alteração no main ou banco de produção de Sumaré.
- Página /filiais.html conecta exclusivamente ao Supabase homolog (projeto sinytzdvqrgztwxcvccd); não usar o index legado da preview como teste de Londrina.
- OPERACAO: um único vínculo por usuário, entra diretamente. ADMIN: todas as filiais e importação; GESTAO: todas as filiais somente leitura. Usuário sem vínculo bloqueado. Vínculos mantidos por administração no banco, não pelo usuário.
- 4 tabelas novas com RLS, sem concessões anônimas, sem alterações nas tabelas pcd existentes. Importação transacional por RPC, validação de autorização e valores, gravação direta revogada, duplicidades bloqueadas.
- Migrações de homologação 20261224030310 e 20261224030700. Não aplicar automaticamente ao projeto de produção.
- Testes de regressão com usuários fictícios, transações revertidas, sem usuários de teste permanentes. PASS: isolamento, gestão read-only, usuário sem vínculo, não escalonamento, duplicidades, valores divergentes, anonimato. Advisor não retornou achados relativos a innova_mf.
- A página tem autenticação e fluxo de seleção, dashboard de programação e prévia de Excel. Ainda não há conta do proprietário no Auth de homolog; não foram provisionados usuários reais. Google OAuth e sessão autenticada precisam ser homologados.
- Parser reflete Planilha2, Planilha3 e Exportação SAPUI5, consolida 1 valor por NF. Não atribui placa/motorista pelo campo transportador, não presume entregas por NF; data de carregamento manual.
- Amostra de 22/12 conferida em ambiente local (sem gravar registros reais): Capital 1 OF, 3 NFs, R$ 106.644,36 confere Excel e XML. Interior 2 OF, 65 NFs: resumo de rota x SAP x XML divergem e ficam bloqueadas. XMLs 68 únicos correspondem a 68 NFs da planilha. Dados e arquivos privados não versionados.
- Próximos passos: autenticação de homolog, cadastro de vínculos reais, integração XML (chave/emitente/série), tratamento de divergências, adaptação dos módulos operacionais e banco dedicado para Londrina, regras tarifárias PR e homologação antes de produção.

## Programação e carregamentos — 24/12/2026
- Migração aplicada somente no projeto homolog: 20261224031738_innova_multi_filial_programming_loading.
- Nova visão `innova_mf_programming` (security_invoker), cadastro de motoristas por filial, programação com placa automática e perfil efetivo, data da rota distinta da data original de carregamento, hora de carregamento, status EMPLACAR / PROGRAMADO / NÃO EMBARCOU, marcação e reversão de carga, reabertura explícita, auditoria por usuário e revisão.
- Interface /filiais.html: navegação lateral, filtros pesquisáveis, paginação, indicadores, ações por linha, cadastro e diálogo de programação; responsividade por CSS, mantendo identidade visual INNOVA. Gestores têm leitura, operação e administradores têm ações dentro das permissões.
- SQL regression pré e pós aplicação PASS com fixtures revertidas: motorista de outra filial recusado, carregamento sem motorista recusado, programação e placa, revisão desatualizada recusada, alterações em rota carregada bloqueadas, reversão, não embarcou/reabertura, cinco eventos de auditoria, gestão somente leitura, isolamento e acesso direto/anon negados.
- Syntax check e teste Node de visibilidade de ações PASS. Advisor pós aplicação não retornou achados relativos às novas tabelas/funções innova_mf. Não houve teste de navegador autenticado nem provisionamento de usuários reais; base de homolog continua zerada (rotas, motoristas, programações, auditoria, vínculos). Não altera produção Sumaré.
- Decisões da fase: não bloquear múltiplas rotas do mesmo motorista no dia (continuidade pode ser legítima); sem cálculo de frete ou pagamento; EM ROTA e CONCLUÍDO reservados à etapa SAC. Não foram habilitados dados financeiros do Interior com divergência pendente.
