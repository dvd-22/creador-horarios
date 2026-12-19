import PropTypes from 'prop-types';
import { Plus, X } from 'lucide-react';

const ScheduleTabs = ({
    tabs,
    activeTabId,
    onSelectTab,
    onAddTab,
    onRequestCloseTab,
    isTabDirty,
    isMobile = false,
}) => (
    <div className="bg-gray-900 overflow-x-auto">
        <div
            className={`relative flex w-max min-w-full items-stretch gap-1 px-2 ${
                isMobile ? 'py-1' : 'pt-1'
            }`}
        >
            {!isMobile && (
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gray-700"
                />
            )}
            <div
                className="relative z-10 flex items-end gap-1"
                role="tablist"
                aria-label="Horarios"
            >
                {tabs.map(tab => {
                    const isActive = tab.id === activeTabId;
                    const isDirty = isTabDirty ? isTabDirty(tab) : false;
                    const label = tab.title || 'Mi horario';

                    return (
                        <div
                            key={tab.id}
                            className={`group flex max-w-[240px] flex-shrink-0 items-stretch rounded-t border ${
                                isActive
                                    ? 'bg-gray-800 text-white border-x-gray-700 border-t-gray-700 border-b-gray-800'
                                    : 'bg-gray-900 text-gray-400 border-gray-700 hover:bg-gray-800/60 hover:text-gray-200'
                            }`}
                        >
                            <button
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                aria-label={label}
                                title={label}
                                onClick={() => onSelectTab(tab.id)}
                                className="flex min-w-0 items-center gap-1.5 border-0 bg-transparent py-1.5 pl-3 pr-1.5 text-sm"
                            >
                                <span className="truncate">{label}</span>
                                {isDirty && (
                                    <span
                                        className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-yellow-400"
                                        title="Cambios sin guardar"
                                    />
                                )}
                            </button>
                            {onRequestCloseTab && (
                                <button
                                    type="button"
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        onRequestCloseTab(tab.id);
                                    }}
                                    className="flex w-6 min-h-0 min-w-0 flex-shrink-0 self-stretch items-center justify-center border-0 bg-transparent p-0 text-gray-300 opacity-0 pointer-events-none transition-opacity group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto focus:opacity-100 focus:pointer-events-auto hover:text-white"
                                    title={`Cerrar horario ${label}`}
                                    aria-label={`Cerrar horario ${label}`}
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>
            <button
                type="button"
                onClick={onAddTab}
                className="relative z-10 flex w-8 min-h-0 min-w-0 flex-shrink-0 self-stretch items-center justify-center rounded border-0 bg-transparent p-0 text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
                title="Agregar horario"
                aria-label="Agregar horario"
            >
                <Plus size={18} />
            </button>
        </div>
    </div>
);

ScheduleTabs.propTypes = {
    tabs: PropTypes.arrayOf(PropTypes.shape({
        id: PropTypes.string.isRequired,
        title: PropTypes.string,
    })).isRequired,
    activeTabId: PropTypes.string,
    onSelectTab: PropTypes.func.isRequired,
    onAddTab: PropTypes.func.isRequired,
    onRequestCloseTab: PropTypes.func,
    isTabDirty: PropTypes.func,
    isMobile: PropTypes.bool,
};

export default ScheduleTabs;
