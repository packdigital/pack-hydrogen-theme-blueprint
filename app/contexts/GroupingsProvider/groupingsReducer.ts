import type {Group, GroupingsState} from '~/lib/types';

export type GroupingsAction =
  | {type: 'ADD_GROUPINGS'; payload: Record<string, Group | null>}
  | {type: 'SET_GROUPING_READY'; payload: {index: number; grouping: Group}};

export const groupingsReducer = (
  state: GroupingsState,
  action: GroupingsAction,
): GroupingsState => {
  switch (action.type) {
    case 'ADD_GROUPINGS': {
      const groupings = [...state.groupings];
      const groupingIndexesMap = {...state.groupingIndexesMap};
      let changed = false;
      /*
       * Only a handle's own lookup maps it. A handle can belong to several
       * groups, and Pack decides which; mapping every member of a group that
       * arrived for another item would let load order pick instead. Every
       * item requests its own handle, so none waits on this
       */
      Object.entries(action.payload).forEach(([handle, grouping]) => {
        if (!grouping) return;
        let index = groupings.findIndex(({id}) => id === grouping.id);
        if (index === -1) {
          const allProducts = [
            ...grouping.products,
            ...grouping.subgroups.flatMap(({products}) => products),
          ];
          index =
            groupings.push({...grouping, allProducts, isReady: false}) - 1;
          changed = true;
        }
        if (groupingIndexesMap[handle] === index) return;
        groupingIndexesMap[handle] = index;
        changed = true;
      });
      return changed ? {groupings, groupingIndexesMap} : state;
    }
    case 'SET_GROUPING_READY': {
      const groupings = [...state.groupings];
      groupings[action.payload.index] = action.payload.grouping;
      return {...state, groupings};
    }
    default:
      throw new Error('Invalid Context action');
  }
};
