FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY index.html tsconfig.json ./
COPY public ./public
COPY src ./src
# Address of the backend baked into the bundle (MIRA gateway, QG link, error reports). Empty: no backend.
ARG VITE_BACKEND_URL=
ENV VITE_BACKEND_URL=$VITE_BACKEND_URL
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.31-alpine
COPY --from=build /app/dist /usr/share/nginx/html
# The files of conf.d are written from these templates at startup, so that conf.d can be an empty
# volume under a read-only root. TERMINAL_URL: the address of the terminal server
# (frontend/Dockerfile.terminal), the service "terminal" of compose.yaml by default.
COPY nginx.conf /etc/nginx/templates/compression.conf.template
COPY templates/default.conf.template /etc/nginx/templates/default.conf.template
ENV TERMINAL_URL=http://terminal:8080 NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
USER nginx
EXPOSE 8080
