import { createContext, useContext } from 'react';

// Kept apart from the provider so that hot-reloading a component never recreates the context.
export const PlannerContext = createContext(null);
export const usePlanner = () => useContext(PlannerContext);
