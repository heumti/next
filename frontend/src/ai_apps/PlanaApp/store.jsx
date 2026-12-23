import { createContext, useContext, useReducer } from 'react';

const initialState = {
  activeMenu: '홈',
  currentProject: null,
  chat: [
    {
      sender: 'ai',
      text: '안녕하세요! PLANA의 AI Tutor예요. 기획이 막히면 편하게 물어보세요.',
    },
  ],
};

function planaReducer(state, action) {
  switch (action.type) {
    case 'plana/setMenu':
      return { ...state, activeMenu: action.payload };
    case 'plana/setProject':
      return { ...state, currentProject: action.payload };
    case 'plana/addChat':
      return { ...state, chat: [...state.chat, action.payload] };
    default:
      return state;
  }
}

export const setMenu = (payload) => ({ type: 'plana/setMenu', payload });
export const setProject = (payload) => ({ type: 'plana/setProject', payload });
export const addChat = (payload) => ({ type: 'plana/addChat', payload });

const PlanaStateContext = createContext(initialState);
const PlanaDispatchContext = createContext(() => {});

export function PlanaProvider({ children }) {
  const [state, dispatch] = useReducer(planaReducer, initialState);
  return (
    <PlanaStateContext.Provider value={state}>
      <PlanaDispatchContext.Provider value={dispatch}>
        {children}
      </PlanaDispatchContext.Provider>
    </PlanaStateContext.Provider>
  );
}

export function useDispatch() {
  return useContext(PlanaDispatchContext);
}

export function useSelector(selector) {
  const state = useContext(PlanaStateContext);
  return selector({ plana: state });
}
