// What the admin calls each tool of the assistants' server (server/core/mcpTools.js MCP_TOOLS, which is the list), by its
// technical name. Spanish t() keys. A tool without words here fails server/test/mcp-page.test.js.
export const MCP_TOOL_WORDS: Record<string, { name: string; desc: string }> = {
  get_agenda: { name: 'Leer la agenda', desc: 'Los eventos y los cumpleaños entre dos días. En modo privado, solo lo que enseñan las pantallas.' },
  list_calendars: { name: 'Ver calendarios y personas', desc: 'En qué calendarios puede apuntar algo y para quién puede ser.' },
  add_event: { name: 'Añadir un evento', desc: 'Lo apunta en un calendario, con su hora, su lugar y para quién es. Sale en las pantallas al momento.' },
  update_event: { name: 'Cambiar un evento', desc: 'Otro día, otra hora, otro título. Si se repite, solo ese día o todos.' },
  delete_event: { name: 'Borrar un evento', desc: 'Lo quita de su calendario. No se puede deshacer.' },
  get_lists: { name: 'Leer las listas', desc: 'Las tareas y la compra de las listas de Marco. Las de Todoist, Google Tasks y Microsoft To Do no las ve.' },
  add_list_items: { name: 'Añadir a una lista', desc: 'Una o varias cosas, en la lista de la compra o en una de tareas.' },
  set_list_item_done: { name: 'Marcar algo como hecho', desc: 'Marca una cosa de una lista, o le quita la marca.' },
  get_meals: { name: 'Leer los menús', desc: 'Qué se come cada día.' },
  set_meal: { name: 'Poner una comida en el menú', desc: 'Escribe una comida de un día, en lugar de la que hubiera, o la quita.' },
  get_routines: { name: 'Ver las rutinas de hoy', desc: 'Las rutinas y las tareas de casa de cada persona, y cuáles están hechas.' },
  list_screens: { name: 'Ver las pantallas', desc: 'Cuáles hay, si están conectadas y si tienen el modo privado.' },
  send_announcement: { name: 'Mandar un aviso', desc: 'Un mensaje en las pantallas durante un rato, con sonido si se lo pides.' },
  set_privacy_mode: { name: 'Poner o quitar el modo privado', desc: 'Esconde en las pantallas los detalles de los eventos privados, hasta que lo quites o hasta una hora.' },
  set_night_mode: { name: 'Poner o quitar el modo noche', desc: 'Baja la luz de las pantallas o las apaga, o las devuelve a su horario.' },
};
