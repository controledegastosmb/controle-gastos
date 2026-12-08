-- Marca como PAGOS os lançamentos já quitados:
--  * cartão de crédito: faturas com vencimento até 10/12/2026 (compras até 03/12/2026)
--  * demais contas: vencimento antes de 01/12/2026
-- Rode no Supabase > SQL Editor > New query > Run
update public.despesas
   set pago = true,
       data_pagamento = coalesce(data_pagamento, vencimento)
 where pago = false
   and (
         ((cartao_id is not null or forma_pagamento = 'Cartão de crédito') and vencimento <= '2026-12-10')
      or ((cartao_id is null and coalesce(forma_pagamento, '') <> 'Cartão de crédito') and vencimento < '2026-12-01')
   );

select count(*) as total_marcados_como_pagos
  from public.despesas where pago = true;
