export class DaySystem {
  day = 1;

  constructor(private total: number) {}

  nextDay(): boolean {
    this.day += 1;
    return this.day <= this.total;
  }
}