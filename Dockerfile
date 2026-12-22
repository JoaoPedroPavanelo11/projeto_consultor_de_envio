# Imagem fixada pelo conteúdo (digest); o Dependabot propõe as atualizações.
FROM node:25-alpine@sha256:bdf2cca6fe3dabd014ea60163eca3f0f7015fbd5c7ee1b0e9ccb4ced6eb02ef4 AS base
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY api/package.json api/
COPY web/package.json web/

FROM base AS compilacao
RUN npm ci
COPY api api
COPY web web
RUN npm run build

FROM base AS dependencias
RUN npm ci --omit=dev --workspace=api

# A imagem final não leva código-fonte, ferramentas de build nem testes.
FROM base
ENV NODE_ENV=production
COPY --from=dependencias /app/node_modules node_modules
COPY --from=compilacao /app/api/dist api/dist
COPY --from=compilacao /app/web/dist web/dist
COPY api/migrations api/migrations
COPY api/dados api/dados
# Os arquivos são do root e o app roda como "node": ele não consegue alterar o próprio código.
USER node
EXPOSE 3000
CMD ["node", "api/dist/server.js"]
