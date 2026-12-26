// Every camera mode in the ballroom and the hall (the matrix, director.harness.ts; the other rooms
// are in the other director.rooms-*.test.ts files, so they run side by side)
import { matrix, MATRIX_ROOMS } from './director.harness';

matrix(MATRIX_ROOMS[4]);
