import { VIEW_W, VIEW_H } from "../config.js";

export class Camera {
  constructor() {
    this.x = 0;
    this.y = 0;
  }
  follow(p) {
    this.x = p.x;
    this.y = p.y;
  }
  sx(wx) {
    return wx - this.x + VIEW_W / 2;
  }
  sy(wy) {
    return wy - this.y + VIEW_H / 2;
  }
}