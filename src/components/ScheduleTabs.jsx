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
    <div
        className={`flex items-center gap-1 bg-gray-900 ${
            isMobile ? 'border-t' : 'border-b'
        } border-gray-700 px-2 py-1 overflow-x-auto`}
    >
        <div
            className="flex items-center gap-1"
            role="tablist"
            aria-label="Horarios"
        >
            {tabs.map(tab => {
                const isActive = tab.id === activeTabId;
                const isDirty = isTabDirty ? isTabDirty(tab) : false;
                const label = tab.title || 'Mi horario';

                return (
                    <div key={tab.id} className="relative group flex-shrink-0">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            aria-label={label}
                            title={label}
                            onClick={() => onSelectTab(tab.id)}
                            className={`flex items-center gap-1.5 max-w-[220px] pl-3 pr-7 py-1.5 rounded-t text-sm transition-colors border-b-2 ${
                                isActive
                                    ? 'bg-gray-800 text-white border-blue-500'
                                    : 'bg-transparent text-gray-400 hover:text-gray-200 hover:bg-gray-800/60 border-transparent'
                            }`}
                        >
                            <span className="truncate">{label}</span>
                            {isDirty && (
                                <span
                                    className="h-1.5 w-1.5 rounded-full bg-yellow-400 flex-shrink-0"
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
                                className="absolute right-1 top-1/2 -translate-y-1/2 p-0.5 rounded text-gray-400 hover:text-white hover:bg-gray-600 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto focus:opacity-100 focus:pointer-events-auto transition-opacity"
                                title={`Cerrar horario ${label}`}
                                aria-label={`Cerrar horario ${label}`}
                            >
                                <X size={12} />
                            </button>
                        )}
                    </div>
                );
            })}
        </div>
        <button
            type="button"
            onClick={onAddTab}
            className="flex-shrink-0 p-1.5 rounded text-gray-300 hover:text-white hover:bg-gray-700 transition-colors"
            title="Agregar horario"
            aria-label="Agregar horario"
        >
            <Plus size={18} />
        </button>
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
