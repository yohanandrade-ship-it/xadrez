# Xadrez do Yohan

Jogo de xadrez online em tempo real para jogar com amigos ou encontrar outra pessoa. O servidor valida todas as jogadas usando as regras oficiais do xadrez.

## Recursos

- Salas privadas com código compartilhável e busca simples de adversário.
- Regras completas, incluindo roque, en passant, promoção, xeque, xeque-mate, empate e afogamento.
- Tabuleiro interativo com indicação de jogadas legais, histórico, orientação para cada jogador e destaque do último lance.
- Ofertas de empate, desistência e revanche.
- Interface responsiva em português.

## Rodar localmente

Requer Node.js 20 ou superior.

```bash
npm install
npm run dev
```

Abra o endereço mostrado pelo Vite. O servidor Socket.IO inicia na porta `3000`; para testar em dispositivos diferentes na mesma rede, configure o cliente para conectar ao endereço do computador que executa o servidor ou use a configuração de proxy abaixo.

Para produção:

```bash
npm run build
npm start
```

O servidor serve o conteúdo compilado de `dist` e a conexão Socket.IO no mesmo endereço. Defina `PORT` conforme o provedor de hospedagem. O endpoint `/health` serve para verificação de saúde.

## Implantação

Publique em um host Node.js que aceite conexões WebSocket (por exemplo, Render, Railway ou um VPS). Configure o comando de build como `npm install && npm run build` e o comando de inicialização como `npm start`. Para várias instâncias do servidor, será necessário adicionar armazenamento compartilhado e um adaptador Socket.IO; o estado atual das salas fica em memória e é destinado a uma única instância.

> Partidas e salas existem enquanto o servidor está ativo; não há contas, banco de dados ou persistência entre reinicializações.
