# Homologação Estabilidade V1
Bloqueio de promoção: nenhum teste de escrita contra produção. Preview não implica isolamento.
## Ambiente
1. Provisionar Supabase separado ou branch de desenvolvimento; confirmar custos, schema, RLS, RPCs, Auth e dados sintéticos/anonimizados. Não copiar segredos, tokens ou credenciais de produção.
2. Inspecionar inicialização do cliente e configurar URL e chave pública exclusivamente no escopo Preview da release. Falhar fechado se o destino não for o projeto de teste esperado.
3. Faixa HOMOLOGAÇÃO e bloqueio de integrações externas no servidor (Gmail, GreenMile, pagamentos, jobs). Verificar ausência de efeitos externos antes de gravar.
4. Aplicar e testar SQL A3.2 somente no banco isolado; habilitar atomicSac e incrementalRoutes somente após verificação. Revisar caminhos legados de escrita, inclusive modal SAC.
5. A4: não publicar pcd_routes diretamente sem auditoria de dados financeiros e RLS. Preferir eventos mínimos autorizados, invalidar consultas e ressincronizar na reconexão; adiar renderização durante edição.
## Checklist (23 grupos)
- [ ] A1.1 Colunas estáveis ao filtrar
- [ ] A1.2 Rolagem horizontal/vertical preservada, inclusive faturamento
- [ ] A1.3 Sem salto durante carregamento
- [ ] A1.4 Alternar Programação/SAC e testar tela estreita
- [ ] A2.1 Status simples atualiza linha; medir latência com base completa
- [ ] A2.2 GM simples atualiza linha; medir requisições
- [ ] A2.3 KPIs correspondem à base filtrada
- [ ] A2.4 Dados financeiros inalterados em edição simples
- [ ] A3.1 Filtros rápidos e debounce
- [ ] A3.2 Resposta antiga não sobrescreve consulta nova
- [ ] A3.3 Dois usuários alteram campos diferentes sem perda
- [ ] A3.4 Mesmo campo: conflito explícito e nenhuma sobrescrita
- [ ] A3.5 Falha de rede, duplo clique e reenvio
- [ ] A4.1 Dois usuários autenticados, permissões e ausência de vazamento
- [ ] A4.2 Alteração remota refletida automaticamente
- [ ] A4.3 Programação/SAC, filtros e edição local preservados
- [ ] A4.4 Reconexão ressincroniza sem reaplicar gravações antigas
- [ ] R1 Importação de rotas, incluindo linhas sem NF
- [ ] R2 Escala e disponibilidade manual persistente
- [ ] R3 Continuidade, transferência e reprogramação
- [ ] R4 Não embarque/cancelamento sem geração financeira indevida
- [ ] R5 Adiantamentos, fechamentos, quitações, saldo; comparação centavo a centavo por motorista/período; idempotência
- [ ] R6 Ocorrências e protocolos; integrações simuladas
## Promoção
Evidências dos 23 grupos, zero divergência financeira, rollback ensaiado, backup imediatamente anterior, aprovação explícita, janela de baixo movimento, monitoramento. Reverter em divergência financeira, erro de gravação ou regressão de desempenho acima do limite acordado. Reverter frontend antes de remover RPC nova; avaliar compatibilidade de dados antes de rollback de banco. Mobile-first completo fica para B.
