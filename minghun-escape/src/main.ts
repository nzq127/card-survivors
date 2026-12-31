import { Game } from './core/game';
import { Lobby } from './ui/lobby';

const uiRoot = document.getElementById('ui-root')!;
let game: Game | null = null;

const lobby = new Lobby(uiRoot, {
  onSingle: () => {
    if (game) return;
    lobby.hide();
    game = new Game('single');
    game.init();
  },
  onNetStart: (mode, session) => {
    if (game) return;
    lobby.hide();
    game = new Game(mode, session);
    game.init();
  },
});

lobby.showLobby();
lobby.tryAutoJoinFromUrl();