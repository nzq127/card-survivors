export function compact(arr) {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (!arr[i].alive) {
      arr[i] = arr[arr.length - 1];
      arr.pop();
    }
  }
}