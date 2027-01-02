import axios from 'axios';
import { getUrls, simpleGetRequest } from './core';

const url = (action) => `${getUrls().API_URL}filter-offset/${action}`;
const post = async (action, body) => (await axios.post(url(action), body)).data;

// The measurement of the filter offsets, a run of the plugin server
export default {
  filterOffsetStatus: () => simpleGetRequest(url('status')),
  filterOffsetResult: () => simpleGetRequest(url('result')),
  /** `positions` are those of the profile, counted from 0 */
  filterOffsetStart: (loops, positions) =>
    post('start', { Loops: loops, FilterPositions: positions }),
  filterOffsetStop: () => simpleGetRequest(url('stop')),
  /** Writes the offsets and switches their use on */
  filterOffsetApply: (position) => post('apply', { NewDefaultFilterPosition: position }),
  filterOffsetDiscard: () => simpleGetRequest(url('discard')),
};
