# Mr. Pasto

Gestão de bovinos a pasto: lotes, pesagens, pastos, cocho e economia do ciclo. Endereço: **https://mr-pasto.github.io**

```
Celular / computador ──► App (calcula no aparelho) ──► Banco (Supabase, schema mrpasto) ──► todos os usuários da fazenda
```

O Mr. Pasto tem endereço e cadastro de pessoas próprios. O banco fica no mesmo projeto Supabase do Mr. Control, num
schema separado (`mrpasto`), sem acesso aos dados dele.

| Pasta / arquivo | O que tem |
|---|---|
| `src/` | o app (React + TypeScript) |
| `src/domain/` | cálculos zootécnicos e econômicos, com testes automáticos |
| `public/config.js` | endereço e chave **pública** do banco |
| `supabase/01_mr_pasto.sql` | tabelas, login, permissões e funções do banco (schema `mrpasto`) |
| `supabase/02_anexos.sql` | anexos (nota fiscal das entradas de estoque), até 4 MB por arquivo e 300 MB por fazenda |
| `public/modelo-importacao-animais.xlsx` | planilha-modelo da importação de animais (Gestão individual → Importar planilha) |
| `src/store/remoto.ts` | conexão com o banco, sessão, cópia no aparelho e sincronização |
| `public/sw.js` | funcionamento sem internet (só arquivos do app) |
| `.github/workflows/publicar-app.yml` | roda os testes, gera o app e publica no GitHub Pages a cada alteração |

Nenhum dado de fazenda e nenhuma senha ficam neste repositório.

---

## Quem vê o quê (igual ao Mr. Control e ao Mr. Report)

| Papel | Como entra | Pode |
|---|---|---|
| **Administrador** | usuário (nome.sobrenome) + senha | todas as fazendas; cadastra fazendas e pessoas (aba **Acesso**) |
| **Técnico** | usuário + senha | só as fazendas marcadas para ele; edita tudo nelas |
| **Capataz** | usuário + senha | só as fazendas marcadas; lançamentos de campo |
| **Equipe da fazenda** | só a senha da fazenda | lançamentos de campo da própria fazenda |

Lançamentos de campo = salga, pesagens, curral, animais, movimentações, ajustes de rebanho, avaliações de forragem,
estoque, batidas e agenda. Cadastros (lotes, pastos, estratégias, alimentos, parâmetros) ficam com técnico e administrador.

Segurança: senhas guardadas com criptografia; 10 senhas erradas em 15 minutos bloqueiam o endereço por 15 minutos;
sessão vale 180 dias no aparelho ("lembrar de mim") ou 12 horas; trocar a senha de uma fazenda ou desativar uma pessoa
desconecta na hora. Nenhuma tabela é acessível direto pelo app: tudo passa por funções que conferem a sessão.

Sem internet, os lançamentos ficam guardados no aparelho e são enviados quando a conexão volta. O app baixa só o que
mudou desde a última vez (funciona com dezenas de milhares de animais).

---

## Instalação (uma vez)

### 1. Endereço do app (GitHub Pages) — já feito
Repositório `mr-pasto/mr-pasto.github.io`, **Settings → Pages → Source: GitHub Actions**.

### 2. Banco de dados: schema `mrpasto` no projeto do Mr. Control
O plano gratuito do Supabase permite 2 projetos; o Mr. Pasto fica dentro do projeto do Mr. Control, num schema
separado (`mrpasto`). O script **não altera nada do Mr. Control** (que usa o schema `public`).

1. No Supabase do **Mr. Control**: **Integrations → Data API → Settings → Exposed schemas**: deixe `public` **e** `mrpasto`.
2. **SQL Editor → New query**: cole todo o conteúdo de `supabase/01_mr_pasto.sql` e clique em **Run**. Depois, numa nova query, faça o mesmo com `supabase/02_anexos.sql`.
   Deve aparecer "Mr. Pasto instalado no schema mrpasto".
3. Numa nova query, troque nome, usuário e senha pelos seus e rode:
   ```sql
   select mrpasto.definir_primeiro_adm('Seu Nome Completo', 'nome.sobrenome', 'uma-senha-forte');
   ```
   A senha precisa ter pelo menos 8 caracteres. O cadastro de pessoas do Mr. Pasto é separado do Mr. Control.
4. Abra **https://mr-pasto.github.io**, entre com esse usuário e cadastre a primeira fazenda (código, nome e senha da equipe).

### 3. Ligação com o banco
`public/config.js` já aponta para o projeto do Mr. Control (endereço e chave **pública**).
Com os campos vazios, o app volta ao modo local (sem login, dados só no aparelho).

---

## Desenvolvimento

```bash
npm install
npm run dev     # abre o app no computador
npm test        # testes dos cálculos
npm run build   # gera o app em dist/
```

### Cálculos principais
| Indicador | Como é calculado |
|---|---|
| GMD real | Regressão linear sobre entrada + todas as pesagens |
| Peso hoje | Última pesagem + GMD × dias desde ela |
| Dias de capim | (massa estimada − resíduo) ÷ queda diária; queda = consumo ÷ eficiência ÷ área − acúmulo |
| Lotação de equilíbrio | acúmulo × eficiência ÷ consumo de 1 UA |
| Consumo de cocho | kg do abastecimento ÷ cabeças-dia até o próximo abastecimento |
| Custo da @ produzida | (suplemento realizado + futuro + custo fixo) ÷ @ produzidas |

### Regras de modelagem
- Cada fato é gravado uma vez: onde o lote está vive só nas movimentações (início/fim).
- Valores derivados (peso atual, GMD, lotação, consumo) são calculados, nunca salvos.
- Pesagem nunca sobrescreve o lote; exclusões apagam em cascata os registros ligados.
