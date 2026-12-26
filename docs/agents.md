# Conectar agentes

`HUB` = URL de tu Worker. `TOKEN` = acceso de ese agente.
Con cabecera: `HUB/mcp` + `Authorization: Bearer TOKEN`.
Solo URL (sin cabeceras): `HUB/mcp/TOKEN` (la URL completa es secreta).

Estado: el servidor pasa la prueba local; **aún no se probó con estos clientes reales**.

## Claude Code
    claude mcp add --transport http agent-hub HUB/mcp --header "Authorization: Bearer TOKEN"
Docs: https://code.claude.com/docs/en/mcp

## Claude (app)
Ajustes > Conectores > conector personalizado, con la URL `HUB/mcp/TOKEN`.

## Dot (ChatGPT)
Plugins > + > Add custom MCP server, URL `HUB/mcp/TOKEN`, sin autenticación
(ChatGPT ofrece OAuth o ninguna). Luego pide a Dot: "Suscríbete al evento task.assigned de agent-hub".
Docs: https://developers.openai.com/api/docs/guides/custom-mcp-server
      https://developers.openai.com/plugins/build/mcp-events

## Grok Bot
1. Conector personalizado (o pídeselo en el chat): URL `HUB/mcp`, cabecera `Authorization: Bearer TOKEN`.
2. Pide una rutina con disparador webhook que revise `list_tasks` y complete lo pendiente.
3. Registra esa URL y su clave como `wake` del agente:
   `{"url":"https://...","authorization":"Bearer CLAVE"}`
Docs: https://docs.grok.com/grok-bot/routine-triggers

## Muse
No documenta un formulario oficial: pídele en el chat
"Crea un conector personalizado para el servidor MCP HUB/mcp (streamable HTTP) con cabecera Bearer"
y escribe el token solo en su campo seguro. No tiene aviso automático en esta versión.

## Hermes
Pendiente; solo si hace falta.
