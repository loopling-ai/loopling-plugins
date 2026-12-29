# loopling

Este plugin leva a geração de vídeo com IA para os fluxos de trabalho (workflows), fluxos de bate-papo (chatflows) e agentes do Dify. Os clipes são pagos com o seu próprio saldo na loopling.

A [loopling](https://loopling.ai) é uma API de vídeo: uma chave e um saldo para vários modelos de vídeo, cada um com o seu preço por segundo de vídeo.

A tabela mostra os modelos de vídeo disponíveis em 29 de dezembro de 2026, com a duração máxima de um clipe e quantas imagens de referência cada um aceita. **Listar modelos de vídeo** mostra a lista atual com os preços; em https://loopling.ai/developers/pricing?lang=pt-BR, você vê os preços mesmo sem uma chave.

| Modelo e ID | Resoluções | Duração máxima | Imagens de referência |
| --- | --- | --- | --- |
| Seedance 2.6 `seedance-2.6` | 720p, 1080p, 4k | 30 s | 30 |
| Seedance 2.6 Flash `seedance-2.6-flash` | 480p, 720p, 1080p | 30 s | 10 |
| Seedance 2.5 `seedance-2.5` | 480p, 720p, 1080p, 4k | 30 s | 30 |
| Seedance 2.5 Flash `seedance-2.5-flash` | 480p, 720p | 30 s | 10 |
| HappyWan `happywan` | 480p, 720p, 1080p | 45 s | 50 |
| MAGI-2.5 `magi-2.5` | 1080p | 30 s | 50 |
| MAGI-2 `magi-2` | 1080p | 30 s | 10 |
| Kling 4.5 `kling-4.5` | 480p, 1080p | 45 s | nenhuma |
| Kling 4.0 `kling-4.0` | 720p, 1080p | 30 s | 10 |
| PixVerse V7 `pixverse-v7` | 480p, 720p, 1080p, 2k | 60 s | 30 |
| Gemini Omni 1.2 Flash `omni-1.2-flash` | 720p, 1080p, 4k | 15 s | 6 |
| Muse Video 2 `muse-video-2` | 720p | 30 s | 20 |
| Seedance 2.0 Mini `seedance-2.0-mini` | 480p, 720p | 15 s | 9 |
| Seedance 2.0 `seedance-2.0` | 480p, 720p, 1080p, 4k | 15 s | 9 |
| Seedance 2.0 Fast `seedance-2.0-fast` | 480p, 720p | 15 s | 9 |

Todos os modelos da tabela, menos o MAGI-2.5 e o MAGI-2, também podem partir de um quadro inicial.

**Está migrando do Sora 2?** A OpenAI encerrou a Videos API em 24 de setembro de 2026. Um fluxo de trabalho que chamava essa API pode usar **Gerar clipe de vídeo** no lugar dela: `size` vira **Resolução** e **Proporção** (`1280x720` é 720p e 16:9, `720x1280` é 720p e 9:16), `seconds` vira **Duração (segundos)** e `input_reference` vira **Quadro inicial**.

Código-fonte: https://github.com/loopling-ai/loopling-plugins/tree/main/dify

![O plugin no Dify](../_assets/plugin-page.png)

## Ferramentas

- **Gerar clipe de vídeo**: gera um clipe a partir de um prompt, com um quadro inicial ou imagens de referência, se você quiser. Retorna um arquivo de vídeo e as variáveis `url`, `generation_id`, `status`, `seconds` e `usd_charged`.
- **Obter clipe de vídeo**: busca um clipe pelo `generation_id`, quando ele ainda não estava pronto ou quando o link expirou (um link vale por 7 dias). A consulta não custa nada.
- **Listar modelos de vídeo**: mostra todos os modelos de vídeo, com o preço por segundo e o que cada um aceita, consultados em tempo real.

Em versões do Dify anteriores à 1.18, algumas telas mostram os textos do plugin em inglês: as ferramentas aparecem como **Make a video clip**, **Get a video clip** e **List video models**.

## Configuração

1. Abra https://loopling.ai/developers?src=dify&lang=pt-BR e clique em **Obter chave de API** (algumas telas estão em inglês). Entre na sua conta, adicione saldo e crie uma chave (`lpl_…`). Ela é mostrada uma única vez.
2. No Dify, abra **Integrações → Ferramentas → loopling** (**Ferramentas → loopling** antes do Dify 1.15), clique em **Configuração de Autorização de Chave da API** e cole a chave. O Dify guarda a chave como segredo; antes de salvar, o plugin confere com a loopling se ela é válida.

## Uso

### Em um fluxo de trabalho ou fluxo de bate-papo

Adicione **Gerar clipe de vídeo** e passe um prompt para ele. O modelo, a resolução, a duração, o som e a espera são definidos no nó. Um clipe custa o preço por segundo do modelo vezes a duração, arredondado para cima até o próximo centavo de dólar.

![O nó que gera o clipe e suas configurações; os modelos e os preços por segundo são consultados em tempo real na loopling](../_assets/node-settings.png)

*Preços de 24 de dezembro de 2026; o nó consulta os preços em tempo real.*

- **Modelo.** A partir do Dify 1.20, a lista mostra os preços atuais. Antes da versão 1.20, a lista é fixa e não traz preços. Se um modelo não estiver nela, digite o ID dele em **ID do modelo**.
- **Imagens.** Use um quadro inicial ou imagens de referência, mas não os dois. Podem ser arquivos do Dify ou links https públicos. JPEG, PNG, WebP, GIF ou HEIC, até 20 MB, de 300 a 6000 px por lado.
- **Resultado.** `files` traz o clipe; `text` diz o que aconteceu e quanto foi cobrado. Em um fluxo de bate-papo, coloque os dois em um nó Resposta, e o clipe chega junto com a resposta, como arquivo de vídeo. Se `status` for `succeeded` e `files` estiver vazio, o clipe foi gerado e cobrado, e o link dele está em `url`. Isso acontece quando o clipe passa de 30 MB ou quando a cópia para o Dify falha.
- **Clipes demorados.** Um clipe curto leva de 1 a 10 minutos; um clipe de mais de 15 segundos pode levar mais de 15 minutos. O nó espera até 4 minutos (o padrão), até 8 minutos (só no Dify auto-hospedado) ou não espera. Se o clipe não ficar pronto nesse tempo, o nó responde com o `generation_id` e o `status` `queued` ou `running`. Para receber o clipe na mesma execução, adicione um nó SE/SENÃO que siga para **Obter clipe de vídeo** quando `status` for `queued` ou `running`. Esse nó espera mais uma vez, e um clipe longo pode precisar de outro igual logo depois. Em **Obter clipe de vídeo**, ative a opção **Tentar novamente em caso de falha**: o nó falha quando não consegue consultar a loopling. Consultar de novo não custa nada, mas executar o fluxo inteiro outra vez geraria um segundo clipe, que também seria cobrado.
- **Status `unknown`.** A loopling não deu uma resposta clara: o clipe pode ter sido aceito e cobrado. `text` diz onde conferir antes de executar de novo.

![Um clipe pronto sendo reproduzido em um fluxo de bate-papo](../_assets/finished-clip.png)

### Em um agente

Adicione **Gerar clipe de vídeo** e **Obter clipe de vídeo**. O agente escreve o prompt e pode repassar o link https de uma imagem. O modelo, a resolução, a duração e o som são definidos nas configurações da ferramenta.

- **Modelo.** Um nó Agent lista os modelos sem preços. Um app de agente não mostra a lista: digite um ID da tabela acima em **ID do modelo** ou deixe em branco para usar o HappyWan.
- **Preço.** Um app de agente criado no Estúdio mantém as suas configurações. Já um nó Agent e um agente da página **Agents** do Dify não as mantêm: se o modelo do agente enviar outro modelo de vídeo, outra resolução ou outra duração (por exemplo, porque um usuário pediu), o Dify usa esse valor. Cada clipe que um usuário pede é pago com o seu saldo, inclusive em um app de agente. Antes de abrir qualquer app para outras pessoas, defina um limite de gastos para a chave dele em https://loopling.ai/developers/keys?lang=pt-BR.
- **Imagens.** Uma imagem enviada no chat não chega às ferramentas de um app de agente. Para usar imagens enviadas, monte um fluxo de trabalho ou um fluxo de bate-papo.
- **O clipe.** Todo agente recebe o link do clipe. A partir do Dify 1.15, um app de agente criado no Estúdio também mostra o clipe como arquivo de vídeo. Um nó Agent recebe só o link, nunca um arquivo.
- **Tempo.** Por padrão, um Dify auto-hospedado dá 10 minutos a um nó Agent para a execução inteira do agente. Por isso, cada chamada ali espera no máximo 4 minutos, e **Obter clipe de vídeo** deixa de esperar quando já se passaram 8 minutos desde o pedido do clipe. Além disso, por padrão, um nó Agent termina depois de 3 rodadas, exatamente o necessário para um clipe: gerar, obter e responder. Se o agente também tiver outras ferramentas, aumente **Maximum Iterations**. Se uma execução puder gerar vários clipes, escolha "Não esperar" em **Esperar pelo clipe** nas duas ferramentas: a execução termina com os IDs dos clipes, e uma execução posterior pode buscar os clipes.

## Uma execução, um clipe

- Cada execução de **Gerar clipe de vídeo** pede um único clipe à loopling. Se não vier uma resposta clara, o mesmo pedido é enviado de novo com a mesma chave de idempotência.
- Uma resolução, duração, proporção ou quantidade de imagens que o modelo não aceita é recusada antes de qualquer envio.
- **Tentar novamente em caso de falha** pode ficar ativado. Quando **Gerar clipe de vídeo** falha, nada foi cobrado: o pedido foi recusado, uma imagem não pôde ser lida ou enviada, não houve conexão com a loopling ou a própria geração do clipe falhou.
- Há uma exceção: o próprio Dify pode fazer o nó falhar depois que a loopling aceitou o clipe, por exemplo quando o disco do Dify está cheio ou quando o limite de tempo dele para uma chamada de plugin é menor que a espera. Nesse caso, uma nova tentativa gera um segundo clipe, que também é cobrado.
- Parar uma execução no Dify não interrompe um clipe que a loopling já aceitou: ele é gerado e cobrado mesmo assim. Você encontra os seus clipes em https://loopling.ai/developers/usage?lang=pt-BR.

## Conexão

Com a sua chave, o plugin só chama `https://loopling.ai/v1`. O clipe pronto é lido do armazenamento de arquivos da loopling (`*.r2.cloudflarestorage.com`) por um link assinado, sem a chave. Um arquivo de imagem é lido no endereço que o Dify informa: o do seu próprio Dify ou, se o arquivo foi adicionado por link, o próprio link.

Em um Dify auto-hospedado, a máquina que executa os plugins precisa acessar por HTTPS os dois hosts da loopling. Três configurações são importantes:

- `FILES_URL` (ou `INTERNAL_FILES_URL`) precisa estar definida, para que os plugins possam ler os arquivos enviados.
- `PLUGIN_MAX_EXECUTION_TIMEOUT` encerra uma chamada de plugin após 10 minutos, por padrão. A espera de 8 minutos precisa desse tempo.
- `PLUGIN_MAX_FILE_SIZE`, em bytes, deve ficar em 30000000 ou mais. Um clipe com mais de 30 MB vem como link, porque versões mais antigas do Dify não aceitam arquivos maiores que isso vindos de um plugin.

## Privacidade

O que sai do Dify, para quem vai e por quanto tempo fica guardado: [PRIVACY.md](../PRIVACY.md) (em inglês) e https://loopling.ai/legal/privacy.

Dúvidas: hello@loopling.ai
