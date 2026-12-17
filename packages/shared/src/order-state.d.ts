import { OrderStatus } from "./enums";
export declare function canTransition(from: OrderStatus, to: OrderStatus): boolean;
export declare function assertTransition(from: OrderStatus, to: OrderStatus): void;
export declare function isTerminal(status: OrderStatus): boolean;
export declare function isCancelled(status: OrderStatus): boolean;
//# sourceMappingURL=order-state.d.ts.map